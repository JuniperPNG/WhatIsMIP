# =================================================================================================
# programme.R — a small restoration programme that runs for several years (modules C4 and C5)
# =================================================================================================
# WHY      Modules C4 and C5 put two questions to one example: when should a plan be revised,
#          and what is it worth to find something out before acting?
# DATA     Invented. 100 candidate sites in two regions. A restored site either establishes or
#          fails. How often restoration establishes in each region is not known for certain.
# NEEDS    90_support/R/course_helpers.R (for solve_model)
# CONTENTS 1. the sites and what is believed about them
#          2. the plan: which site in which year
#          3. running the programme forward, year by year
# =================================================================================================

# ==== 1. the sites and what is believed about them ===============================================

#' The programme: the sites, how long it runs, the yearly budget, and the starting beliefs.
make_programme <- function(seed = 7, n_side = 10, horizon = 6, budget_share = 0.05) {
  set.seed(seed)
  s <- expand.grid(col = seq_len(n_side), row = seq_len(n_side))
  s$id     <- seq_len(nrow(s))
  s$region <- ifelse(s$col <= n_side / 2, "lowland", "upland")
  # benefit per year once the restoration has established; lowland sites offer more
  s$benefit <- round(ifelse(s$region == "lowland", stats::runif(nrow(s), 6, 10),
                            stats::runif(nrow(s), 4.5, 7.5)), 1)
  s$cost    <- round(stats::runif(nrow(s), 1, 3), 1)
  list(
    sites   = s,
    horizon = horizon,                                    # the programme runs for this many years
    budget  = round(budget_share * sum(s$cost), 1),       # money available each year
    # What is believed about the chance that a restored site establishes, held as the number
    # of successes and failures seen so far. Upland is well known: 14 of 20 past sites
    # established. Lowland is barely known: 2 of 4.
    prior   = list(lowland = c(success = 2, failure = 2), upland = c(success = 14, failure = 6))
  )
}

# The believed rate is simply successes divided by attempts.
believed_rate <- function(belief) vapply(belief, function(b) b[["success"]] / sum(b), numeric(1))

# ==== 2. the plan: which site in which year ======================================================

#' One year's choice: the sites with the largest total expected benefit that the budget can buy.
#' A yes/no variable per site and one budget row, solved to proven optimality by HiGHS.
best_sites <- function(sites, rate, budget) {
  if (nrow(sites) == 0) return(logical(0))
  r <- solve_model(sites$benefit * rate[sites$region], matrix(sites$cost, nrow = 1),
                   lhs = -Inf, rhs = budget, maximum = TRUE, types = "I")
  if (r$status != "Optimal") stop("FAIL-FAST: the yearly model was not solved (", r$status, ").", call. = FALSE)
  r$x > 0.5
}

#' The plan: which site in which of the remaining years.
#' A site restored in year t earns its benefit in every year from t to the last year, so the
#' best sites go first. The plan is built one year at a time: the best set for the first year,
#' then the best set from what is left for the next year, and so on.
#'   sites   data frame with benefit, cost and region
#'   years   the years still to plan, for example 2:5
#'   rate    believed chance of establishing, c(lowland = , upland = )
#'   budget  money available each year (one number, or one per year)
#'   horizon the last year of the programme
#' Returns the year chosen for each site (NA = not restored) and the expected value of the plan.
plan_programme <- function(sites, years, rate, budget, horizon = max(years)) {
  budget <- rep_len(budget, length(years))
  year   <- rep(NA_integer_, nrow(sites))
  for (k in seq_along(years)) {
    left <- which(is.na(year))
    year[left[best_sites(sites[left, ], rate, budget[k])]] <- years[k]
  }
  list(year = year, value = plan_value(sites, year, rate, horizon))
}

#' Expected benefit-years of a given plan under a given belief.
plan_value <- function(sites, year, rate, horizon) {
  sum(sites$benefit * rate[sites$region] * (horizon - year + 1), na.rm = TRUE)
}

#' The same plan as ONE model for all years at once (slower; used once, as a check).
#' Variables x[i, t] = 1 if site i is restored in year t.
plan_all_at_once <- function(sites, years, rate, budget, horizon = max(years), time_limit = 30) {
  n <- nrow(sites)
  K <- length(years)
  worth <- outer(sites$benefit * rate[sites$region], horizon - years + 1)   # one column per year
  once  <- Matrix::sparseMatrix(i = rep(seq_len(n), K), j = seq_len(n * K), x = 1, dims = c(n, n * K))
  money <- Matrix::sparseMatrix(i = rep(seq_len(K), each = n), j = seq_len(n * K),
                                x = rep(sites$cost, K), dims = c(K, n * K))
  r <- solve_model(as.vector(worth), rbind(once, money), lhs = rep(-Inf, n + K),
                   rhs = c(rep(1, n), rep_len(budget, K)), maximum = TRUE, types = "I",
                   time_limit = time_limit)
  x <- matrix(r$x > 0.5, n, K)
  list(year = ifelse(rowSums(x) > 0, years[max.col(x, ties.method = "first")], NA_integer_),
       value = r$value, status = r$status, seconds = r$seconds)
}

# ==== 3. running the programme forward, year by year =============================================

#' Carry out the programme in one possible world.
#'   truth     the real chance of establishing, c(lowland = , upland = ), unknown to the planner
#'   strategy  "fixed"   plan once and never look again
#'             "yearly"  re-plan every year with what has been learnt
#'             "trigger" re-plan only when the current plan is expected to fall more than
#'                       `tolerance` (a share) short of the best plan available
#'   luck      one random number per site, drawn once, so every strategy meets the same luck
#'   first     the plan made before year 1 (worked out here if not supplied)
#' Returns what the programme earned, how often the plan changed, and a year-by-year record.
run_programme <- function(sites, truth, strategy = c("fixed", "yearly", "trigger"), budget,
                          horizon, prior, tolerance = 0.02,
                          luck = stats::runif(nrow(sites)), first = NULL) {
  strategy <- match.arg(strategy)
  n <- nrow(sites)
  establishes <- luck < truth[sites$region]
  belief  <- prior
  tried   <- rep(FALSE, n)
  plan    <- if (is.null(first)) {
    plan_programme(sites, seq_len(horizon), believed_rate(belief), budget, horizon)$year
  } else first
  earned  <- 0
  record  <- vector("list", horizon)
  for (t in seq_len(horizon)) {
    rate      <- believed_rate(belief)
    shortfall <- 0
    replanned <- FALSE
    changed   <- 0
    if (t > 1 && strategy != "fixed") {
      open  <- which(!tried)
      fresh <- plan_programme(sites[open, ], t:horizon, rate, budget, horizon)
      # how far the plan in hand is expected to fall short of the best plan, as a share
      shortfall <- (fresh$value - plan_value(sites[open, ], plan[open], rate, horizon)) / fresh$value
      if (strategy == "yearly" || shortfall > tolerance) {
        changed   <- sum(!mapply(identical, plan[open], fresh$year))
        replanned <- changed > 0
        plan[open] <- fresh$year
      }
    }
    now <- which(!is.na(plan) & plan == t)
    tried[now] <- TRUE
    earned <- earned + sum(sites$benefit[now] * establishes[now]) * (horizon - t + 1)
    record[[t]] <- data.frame(
      year = t, lowland_rate = rate[["lowland"]], upland_rate = rate[["upland"]],
      lowland_seen = sum(belief$lowland), shortfall = shortfall, replanned = replanned,
      moved = changed, lowland_sites = sum(sites$region[now] == "lowland"), sites = length(now)
    )
    for (g in names(belief)) {
      seen <- now[sites$region[now] == g]
      belief[[g]] <- belief[[g]] + c(sum(establishes[seen]), sum(!establishes[seen]))
    }
  }
  record <- do.call(rbind, record)
  list(earned = earned, replans = sum(record$replanned), moved = sum(record$moved),
       lowland_tried = sum(record$lowland_sites), record = record, belief = belief)
}
