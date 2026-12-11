# =================================================================================================
# loops.R — lab D10's farm in transition, and three loops that re-plan it as monitoring arrives
# =================================================================================================
# AIM      One small farm, one uncertain number and three ways of deciding year by year: a rolling
#          MIP whose coefficients are updated from the data, an exact Markov decision process (rate
#          known) and its partially observable version (rate unknown), and tabular Q-learning. All
#          three meet the same simulator, so they can be compared on the same futures
# CONTEXT  Lab D3's landscape, its plain scorer coffee_score() and module C1's kernel and cap are
#          reused unchanged. New here: plantings that establish or fail, a lag before shade trees
#          act, a crew that plants at most a few plots a year, and beliefs kept as two counts
# WORKFLOW 1. the farm, its income table and the year weights
#          2. sets of plots as whole numbers, and the actions a crew can take
#          3. exact backward induction: the Bellman equation, for a known or a believed rate
#          4. the certainty-equivalent MIP (HiGHS) and the rolling loop built on it
#          5. three baselines: do nothing, plan once, a rule of thumb
#          6. tabular Q-learning
#          7. common futures, and one future played out
#          8. a trial before planting starts, and what it is worth
# USAGE    source("90_support/R/course_helpers.R"); source("90_support/R/coffee.R");
#          source("90_support/R/loops.R")
#          Scripts in 90_support/R/simulations/d10_*.R use it; lab D10 reads what they store in
#          90_support/data/sim/
# RULE     As for 90_support/R/coffee.R: pages are frozen, so a function here is never changed in
#          place once a page uses it. New needs go in new functions
# DATA     All invented. Money is in $1,000, as in lab D3
# =================================================================================================

# ---- 0. settings shared by every script of the lab ----------------------------------------------

LOOPS_SETTINGS <- list(
  seed = 3,                          # lab D3's landscape
  corner = c(col = 1, row = 9),      # the farm: the top-left corner of that landscape
  width = 3, height = 2,             # three plots across, two up: six coffee plots
  action_years = 4,                  # planting happens in years 1 to 4
  crew = 2,                          # the crew plants at most two plots a year
  horizon = 12,                      # income is counted for twelve years
  lag = 3,                           # shade trees act from the third year after they establish
  prior = c(a = 3, b = 2),           # borrowed: 3 established out of 5 plantings in another region
  stress = c(a = 2, b = 3),          # the stress test: that borrowed record was too optimistic
  trial_size = 10,                   # test patches that can be planted before the programme starts
  trial_cost = 0.1                   # what those test patches cost ($1,000)
)

# ---- 1. the farm, its income table and the year weights -----------------------------------------

#' The farm: a block of lab D3's landscape, every plot of it in coffee. Plot numbers run along the
#' rows from the farm's bottom-left corner. Only the farm's own plots shelter one another: the
#' neighbours' coffee is someone else's, so it is left out
loops_farm <- function(settings = LOOPS_SETTINGS) {
  land <- make_coffee_landscape(seed = settings$seed, n_side = 10)
  c0 <- settings$corner[["col"]]; r0 <- settings$corner[["row"]]
  inside <- land$col >= c0 & land$col < c0 + settings$width & land$row >= r0 & land$row < r0 + settings$height
  farm <- land[inside, ]
  if (!all(farm$now == "coffee")) stop("FAIL-FAST: every plot of the farm must be in coffee.", call. = FALSE)
  farm$landscape_id <- farm$id
  farm$col <- farm$col - c0 + 1
  farm$row <- farm$row - r0 + 1
  farm <- farm[order(farm$row, farm$col), ]
  farm$id <- seq_len(nrow(farm))
  rownames(farm) <- NULL
  farm
}

#' A set of plots is held as one whole number: plot q is in the set when bit q - 1 is on. A farm of
#' six plots has 2^6 = 64 sets, numbered 0 (no plot) to 63 (every plot)
set_of <- function(plots) as.integer(sum(bitwShiftL(1L, as.integer(plots) - 1L)))
plots_of <- function(set, n) which(bitwAnd(as.integer(set), bitwShiftL(1L, 0:(n - 1))) > 0)
set_size <- function(sets) {
  sets <- as.integer(sets); out <- integer(length(sets))
  while (any(sets > 0)) { out <- out + bitwAnd(sets, 1L); sets <- bitwShiftR(sets, 1L) }
  out
}

#' Yearly gain over sun coffee of every set of shaded plots, scored by lab D3's plain scorer
gain_table <- function(farm, rules = coffee_rules) {
  n <- nrow(farm)
  base <- coffee_score(farm, rep("keep", n), rules)$income
  vapply(0:(2^n - 1), function(set) {
    plan <- rep("keep", n); plan[plots_of(set, n)] <- "shade"
    coffee_score(farm, plan, rules)$income - base
  }, numeric(1))
}

#' How many income years each end-of-year set is counted for. Trees that establish in year k act from
#' year k + lag, so income year y shows the set as it was at the end of year y - lag. The set only
#' grows, and after the last action year it stops changing: w[k] counts the years that show set k
year_weights <- function(horizon, action_years, lag) {
  w <- numeric(action_years)
  for (y in seq_len(horizon)) {
    k <- min(max(y - lag, 0), action_years)
    if (k >= 1) w[k] <- w[k] + 1
  }
  w
}

#' The same total counted the long way: year by year with coffee_score(), from the sets at the end of
#' each action year. Used to check the year weights (an off-by-one here would shift every result)
gain_year_by_year <- function(farm, sets, horizon, lag, rules = coffee_rules) {
  n <- nrow(farm); T <- length(sets)
  base <- coffee_score(farm, rep("keep", n), rules)$income
  sum(vapply(seq_len(horizon), function(y) {
    k <- min(max(y - lag, 0), T)
    plan <- rep("keep", n)
    if (k >= 1) plan[plots_of(sets[k], n)] <- "shade"
    coffee_score(farm, plan, rules)$income - base
  }, numeric(1)))
}

# ---- 2. actions, and the problem in one list ----------------------------------------------------

#' Every action a crew of `crew` can take in one year: a set of at most `crew` plots to plant. For
#' each, its cost and the sets of plots that could establish (every subset of the planted plots)
make_actions <- function(farm, crew) {
  n <- nrow(farm)
  sets <- (0:(2^n - 1))[set_size(0:(2^n - 1)) <= crew]
  lapply(sets, function(A) {
    plots <- plots_of(A, n)
    outcomes <- integer(0); s <- A
    repeat { outcomes <- c(outcomes, s); if (s == 0) break; s <- bitwAnd(s - 1L, A) }
    list(set = A, plots = plots, k = length(plots), cost = sum(farm$cost_shade[plots]),
         outcomes = outcomes, j = set_size(outcomes))
  })
}

#' The whole problem in one list, so that every loop sees exactly the same farm and rules
loops_problem <- function(settings = LOOPS_SETTINGS, farm = loops_farm(settings), rules = coffee_rules) {
  n <- nrow(farm)
  if (n > 16) stop("FAIL-FAST: the exact methods need a small farm (at most 16 plots).", call. = FALSE)
  acts <- make_actions(farm, settings$crew)
  sets <- 0:(2^n - 1)
  act_sets <- vapply(acts, function(a) a$set, integer(1))
  valid <- lapply(sets, function(E) which(bitwAnd(act_sets, E) == 0L))   # actions that plant no shaded plot
  list(farm = farm, n = n, M = 2^n, T = settings$action_years, crew = settings$crew,
       horizon = settings$horizon, lag = settings$lag,
       w = year_weights(settings$horizon, settings$action_years, settings$lag),
       gain = gain_table(farm, rules), size = set_size(sets), acts = acts, valid = valid,
       nothing = 1L, prior = settings$prior, rules = rules, settings = settings)
}

#' The index of the action that plants exactly `plots`
action_index <- function(problem, plots) {
  A <- set_of(plots)
  i <- which(vapply(problem$acts, function(a) a$set == A, logical(1)))
  if (length(i) != 1) stop("FAIL-FAST: no such action (too many plots for the crew?).", call. = FALSE)
  i
}

#' Can the state (year t, established set E, f failures) arise at all? Each year the crew plants at
#' most `crew` plots, so successes and failures together are at most crew * (t - 1)
state_possible <- function(problem, t, E, f) problem$size[E + 1] + f <= problem$crew * (t - 1)

# ---- 3. exact backward induction ----------------------------------------------------------------

#' The chance of each outcome of an action when the establishment rate p is known: every planted
#' plot establishes with probability p, on its own
known_rate <- function(p) function(s, f, act) p^act$j * (1 - p)^(act$k - act$j)

#' The chance of each outcome when the rate is not known and the belief is Beta(a + s, b + f): s
#' established and f failed so far, on top of a prior of a and b. This is the beta-binomial model;
#' outcomes of plots planted in the same year are linked, because they share the unknown rate
believed_rate <- function(a, b) function(s, f, act) exp(lbeta(a + s + act$j, b + f + act$k - act$j) - lbeta(a + s, b + f))

#' Backward induction from the last action year to the first: the Bellman equation, applied to every
#' state. With choose = NULL each state takes its best action (ties go to the first action in the
#' list, which plants least). With choose(t, E, f) giving an action, the same pass returns that
#' policy's exact expected value instead. track_failures = FALSE drops the failure count from the
#' state, which is right only when the rate is known
backward_induction <- function(problem, outcome_prob, choose = NULL, track_failures = TRUE) {
  T <- problem$T; M <- problem$M
  FM <- if (track_failures) problem$crew * T else 0
  V <- array(0, c(T + 1, M, FM + 1))
  policy <- array(NA_integer_, c(T, M, FM + 1))
  for (t in T:1) {
    for (E in 0:(M - 1)) {
      s <- problem$size[E + 1]
      if (s > problem$crew * (t - 1)) next
      f_range <- if (track_failures) 0:(problem$crew * (t - 1) - s) else 0
      for (f in f_range) {
        cand <- if (is.null(choose)) problem$valid[[E + 1]] else choose(t, E, f)
        best <- -Inf; arg <- NA_integer_
        for (i in cand) {
          act <- problem$acts[[i]]
          if (bitwAnd(act$set, E) != 0L) stop("FAIL-FAST: a policy planted a plot that is already shaded.", call. = FALSE)
          pr <- outcome_prob(s, f, act)
          E2 <- bitwOr(E, act$outcomes)
          f2 <- if (track_failures) f + act$k - act$j else rep(0, length(E2))
          val <- -act$cost + sum(pr * (problem$w[t] * problem$gain[E2 + 1] + V[cbind(t + 1, E2 + 1, f2 + 1)]))
          if (val > best + 1e-12) { best <- val; arg <- i }
        }
        V[t, E + 1, f + 1] <- best
        policy[t, E + 1, f + 1] <- arg
      }
    }
  }
  list(V = V, policy = policy, value = V[1, 1, 1])
}

#' The best policy when the rate is known (a Markov decision process)
solve_mdp <- function(problem, p) backward_induction(problem, known_rate(p), track_failures = FALSE)

#' The best policy when the rate is unknown and believed to follow Beta(a, b) (a partially
#' observable Markov decision process; its belief states are the counts)
solve_pomdp <- function(problem, prior = problem$prior) backward_induction(problem, believed_rate(prior[[1]], prior[[2]]))

#' A policy read from a table (year by set by failures) as a function of the state
table_policy <- function(tab) function(t, E, f) tab[t, E + 1, min(f, dim(tab)[3] - 1) + 1]

#' Exact expected value of a policy when the rate is drawn from Beta(truth). The truth may differ
#' from the prior the policy was built for: that is the stress test
policy_value <- function(problem, policy, truth = problem$prior) {
  backward_induction(problem, believed_rate(truth[[1]], truth[[2]]), choose = policy)$value
}

#' Exact expected value of a policy when the rate is known to be p
policy_value_known <- function(problem, policy, p) {
  backward_induction(problem, known_rate(p), choose = policy)$value
}

#' Write a policy down as a table over every possible state (for storage, and for figures)
policy_table <- function(problem, policy) {
  FM <- problem$crew * problem$T
  tab <- array(NA_integer_, c(problem$T, problem$M, FM + 1))
  for (t in seq_len(problem$T)) for (E in 0:(problem$M - 1)) for (f in 0:FM)
    if (state_possible(problem, t, E, f)) tab[t, E + 1, f + 1] <- policy(t, E, f)
  tab
}

#' How many states are possible, for a farm of n plots (used for the growth table)
count_states <- function(n, crew, T) {
  sum(vapply(seq_len(T), function(t) {
    s <- 0:min(n, crew * (t - 1))
    sum(choose(n, s) * (crew * (t - 1) - s + 1))
  }, numeric(1)))
}

# ---- 4. the certainty-equivalent MIP and the rolling loop ---------------------------------------

#' The plan for years t to T that a planner would make if the establishment rate were exactly phat.
#' Variables: x[q, y], plant free plot q in year y (yes or no), then s[p, k], the share of borer
#' damage removed in plot p in the set of the end of year k. A planted plot counts as phat of a
#' shaded plot from the end of its planting year: the expected habitat, as if it were certain.
#' Each plot is planted at most once in the plan (the model does not expect failures to replant).
#' `established` is a logical vector by plot. Returns the schedule (plots by year), the value the
#' model promises for years t to T (gain over sun coffee, minus costs) and what the solver reported
ce_mip <- function(farm, established, t, T, crew, w, phat, rules = coffee_rules, time_limit = 60) {
  n <- nrow(farm)
  K <- coffee_kernel(farm, rules)
  free <- which(!established); nf <- length(free)
  years <- t:T; ny <- length(years)
  nx <- nf * ny; nv <- nx + n * ny
  xi <- function(i, y) (y - 1) * nf + i                  # i: position among free plots; y: 1 = year t
  si <- function(p, y) nx + (y - 1) * n + p
  risk <- farm$value * farm$damage
  obj <- numeric(nv)
  for (y in seq_len(ny)) if (nf > 0) obj[xi(seq_len(nf), y)] <- -farm$cost_shade[free]
  for (k in seq_len(ny)) {
    wk <- w[years[k]]
    obj[si(seq_len(n), k)] <- wk * risk                                       # borer loss removed
    if (nf > 0) for (y in seq_len(k))                                         # shade's toll, expected
      obj[xi(seq_len(nf), y)] <- obj[xi(seq_len(nf), y)] - wk * rules$shade_loss * farm$value[free] * phat
  }
  constant <- -sum(w[years]) * rules$shade_loss * sum(farm$value[established])   # toll of shaded plots
  rows <- list(); lhs <- c(); rhs <- c()
  add <- function(v, lo, hi) { rows[[length(rows) + 1]] <<- v; lhs <<- c(lhs, lo); rhs <<- c(rhs, hi) }
  if (nf > 0) {
    for (i in seq_len(nf)) { v <- numeric(nv); v[xi(i, seq_len(ny))] <- 1; add(v, 0, 1) }   # once in the plan
    for (y in seq_len(ny)) { v <- numeric(nv); v[xi(seq_len(nf), y)] <- 1; add(v, 0, crew) } # the crew
  }
  for (k in seq_len(ny)) for (p in seq_len(n)) {
    v <- numeric(nv); v[si(p, k)] <- 1                    # s[p, k] <= sum_q K[p, q] h[q, k] / 2
    if (nf > 0) for (y in seq_len(k)) v[xi(seq_len(nf), y)] <- -rules$shade_habitat * K[p, free] * phat
    add(v, -Inf, rules$shade_habitat * sum(K[p, established]))
  }
  upper <- c(rep(1, nx), rep(rules$cap, n * ny))
  r <- solve_model(obj, do.call(rbind, rows), lhs, rhs, maximum = TRUE,
                   types = c(rep("I", nx), rep("C", n * ny)), lower = 0, upper = upper,
                   time_limit = time_limit, rel_gap = 0)
  if (!identical(r$status, "Optimal")) stop("FAIL-FAST: the plan was not solved to optimality (", r$status, ").", call. = FALSE)
  schedule <- lapply(seq_len(ny), function(y) if (nf == 0) integer(0) else free[r$x[xi(seq_len(nf), y)] > 0.5])
  list(schedule = schedule, promise = r$value + constant, seconds = r$seconds, status = r$status,
       variables = nv, constraints = length(lhs))
}

#' The estimate of the rate that the rolling loop plans with. "shrunk" is the mean of the belief
#' Beta(a + s, b + f): the farm's own record pulled towards the borrowed one. "raw" is the farm's own
#' record alone, s / (s + f), and the borrowed figure a / (a + b) before there is any record
rate_estimate <- function(s, f, prior, estimate = "shrunk") {
  a <- prior[[1]]; b <- prior[[2]]
  if (estimate == "shrunk") return((a + s) / (a + b + s + f))
  if (s + f == 0) a / (a + b) else s / (s + f)
}

#' The rolling loop as a policy: in each state, solve the certainty-equivalent MIP for the years left
#' with today's estimate, and do this year's part of the plan. Solutions are kept, so a state met
#' twice is solved once; attr(, "stats") counts the solves and their seconds
rolling_policy <- function(problem, estimate = "shrunk", prior = problem$prior) {
  cache <- new.env(); stats <- new.env(); stats$solves <- 0; stats$seconds <- 0
  pol <- function(t, E, f) {
    key <- paste(t, E, f)
    hit <- cache[[key]]
    if (!is.null(hit)) return(hit)
    phat <- rate_estimate(problem$size[E + 1], f, prior, estimate)
    established <- seq_len(problem$n) %in% plots_of(E, problem$n)
    r <- ce_mip(problem$farm, established, t, problem$T, problem$crew, problem$w, phat, problem$rules)
    stats$solves <- stats$solves + 1; stats$seconds <- stats$seconds + r$seconds
    a <- action_index(problem, r$schedule[[1]])
    assign(key, a, envir = cache)
    a
  }
  attr(pol, "stats") <- stats
  pol
}

#' The same loop with the exact farm model in place of the MIP: in each state, act as if the rate
#' were exactly today's estimate, but plan with plantings that establish or fail (the known-rate
#' Markov decision process) rather than with fractions of a shaded plot. Possible only on a small
#' farm. Comparing it with the MIP loop separates what the MIP's averaging costs from what
#' ignoring future learning costs
ce_exact_policy <- function(problem, estimate = "shrunk", prior = problem$prior) {
  cache <- new.env()
  function(t, E, f) {
    phat <- rate_estimate(problem$size[E + 1], f, prior, estimate)
    key <- sprintf("%.12f", phat)
    tab <- cache[[key]]
    if (is.null(tab)) { tab <- solve_mdp(problem, phat)$policy; assign(key, tab, envir = cache) }
    tab[t, E + 1, 1]
  }
}

# ---- 4b. a scenario MIP inside the loop (added 29 November 2026; nothing above changed) --------

#' A two-stage scenario MIP for year t, in the manner of module B13. Stage 1 is this year's
#' planting, x[i] for each free plot. The scenarios are every pattern of which free plots would
#' establish if planted this year, 2^(free plots) of them, each weighted by its exact chance under
#' the belief Beta(belief) (or under a known rate p_known): the beta-binomial model makes the
#' patterns exchangeable, so their weights stay right whichever plots are planted. Stage 2 is
#' planned separately in each scenario: later plantings y[s, i, tau], which may replant a plot whose
#' trees failed this year, counted as today's estimate of a shaded plot, as in ce_mip(). So the model
#' sees this year's failures and the replanting they allow, but plans later years with today's
#' estimate and does not plan to learn. Returns this year's plots, the expected value the model
#' promises for years t to T, and what the solver reported
#' With `sampled` (a number of scenarios) and a `seed`, the patterns are drawn instead of listed,
#' each with equal weight, for farms too big to list them all: a rate is drawn from the belief for
#' each scenario, then each free plot establishes with that rate (sample average approximation)
#' must_prove = FALSE returns the best plan found when the time limit stops the search, with the
#' solver's remaining gap, instead of stopping
scenario_mip <- function(farm, established, t, T, crew, w, belief = NULL, p_known = NULL,
                         rules = coffee_rules, time_limit = 300, sampled = NULL, seed = 1, must_prove = TRUE) {
  n <- nrow(farm); K <- coffee_kernel(farm, rules)
  free <- which(!established); nf <- length(free)
  years <- t:T; ny <- length(years)
  later <- if (t < T) (t + 1):T else integer(0); nl <- length(later)
  toll_E <- -sum(w[years]) * rules$shade_loss * sum(farm$value[established])
  if (nf == 0) return(list(plant = integer(0), promise = toll_E + sum(w[years]) *
                             sum(farm$value * farm$damage * pmin(rules$cap, rules$shade_habitat * as.numeric(K %*% established))),
                           seconds = 0, status = "Optimal", variables = 0, constraints = 0, scenarios = 0))
  phat <- if (!is.null(p_known)) p_known else belief[[1]] / sum(belief)
  if (!is.null(sampled)) {                                              # drawn patterns, equal weights
    set.seed(seed)
    rate <- if (!is.null(p_known)) rep(p_known, sampled) else stats::rbeta(sampled, belief[[1]], belief[[2]])
    pattern <- 1 * (matrix(stats::runif(sampled * nf), sampled, nf) < rate)
    weight <- rep(1 / sampled, sampled)
  } else {
    pattern <- as.matrix(expand.grid(rep(list(0:1), nf)))             # one row per scenario
    j <- rowSums(pattern)
    weight <- if (!is.null(p_known)) p_known^j * (1 - p_known)^(nf - j) else
      exp(lbeta(belief[[1]] + j, belief[[2]] + nf - j) - lbeta(belief[[1]], belief[[2]]))
  }
  keep <- weight > 1e-15
  pattern <- pattern[keep, , drop = FALSE]; weight <- weight[keep]; M <- nrow(pattern)
  if (abs(sum(weight) - 1) > 1e-9) stop("FAIL-FAST: scenario weights do not add up to 1.", call. = FALSE)
  nx <- nf; nyv <- M * nf * nl
  iy <- function(s, i, l) nx + ((s - 1) * nf + (i - 1)) * nl + l
  isg <- function(s, p, k) nx + nyv + ((s - 1) * n + (p - 1)) * ny + k
  nv <- nx + nyv + M * n * ny
  toll <- rules$shade_loss * farm$value; risk <- farm$value * farm$damage
  obj <- numeric(nv)
  obj[seq_len(nf)] <- -farm$cost_shade[free] - toll[free] * sum(w[years]) * colSums(weight * pattern)
  for (s in seq_len(M)) {
    for (l in seq_len(nl)) {
      shows <- sum(w[years[years >= later[l]]])                        # sets in which a planting of year later[l] counts
      obj[iy(s, seq_len(nf), l)] <- -weight[s] * (farm$cost_shade[free] + toll[free] * phat * shows)
    }
    for (k in seq_len(ny)) obj[isg(s, seq_len(n), k)] <- weight[s] * w[years[k]] * risk
  }
  ii <- integer(0); jj <- integer(0); xx <- numeric(0); lhs <- numeric(0); rhs <- numeric(0); row <- 0
  put <- function(cols, vals, lo, hi) {
    row <<- row + 1; ii <<- c(ii, rep(row, length(cols))); jj <<- c(jj, cols); xx <<- c(xx, vals)
    lhs <<- c(lhs, lo); rhs <<- c(rhs, hi)
  }
  put(seq_len(nf), rep(1, nf), 0, crew)                                # this year's crew
  for (s in seq_len(M)) {
    for (i in seq_len(nf)) {                                            # established this year, or planted once later
      cols <- c(i, if (nl) iy(s, i, seq_len(nl))); vals <- c(pattern[s, i], rep(1, nl))
      put(cols[vals != 0], vals[vals != 0], 0, 1)
    }
    for (l in seq_len(nl)) put(iy(s, seq_len(nf), l), rep(1, nf), 0, crew)   # the crew in later years
    for (k in seq_len(ny)) for (p in seq_len(n)) {                      # protection: s <= K h / 2
      cols <- isg(s, p, k); vals <- 1
      kx <- -rules$shade_habitat * K[p, free] * pattern[s, ]
      cols <- c(cols, seq_len(nf)[kx != 0]); vals <- c(vals, kx[kx != 0])
      for (l in seq_len(nl)) if (later[l] <= years[k]) {
        cols <- c(cols, iy(s, seq_len(nf), l)); vals <- c(vals, -rules$shade_habitat * K[p, free] * phat)
      }
      put(cols, vals, -Inf, rules$shade_habitat * sum(K[p, established]))
    }
  }
  A <- Matrix::sparseMatrix(i = ii, j = jj, x = xx, dims = c(row, nv))
  r <- solve_model(obj, A, lhs, rhs, maximum = TRUE, types = c(rep("I", nx + nyv), rep("C", M * n * ny)),
                   lower = 0, upper = c(rep(1, nx + nyv), rep(rules$cap, M * n * ny)),
                   time_limit = time_limit, rel_gap = 0)
  if (!identical(r$status, "Optimal") && must_prove) stop("FAIL-FAST: the scenario MIP was not solved to optimality (", r$status, ").", call. = FALSE)
  found <- length(r$x) == nv
  list(plant = if (found) free[r$x[seq_len(nf)] > 0.5] else integer(0), promise = if (found) r$value + toll_E else NA_real_,
       seconds = r$seconds, status = r$status, gap = r$gap, variables = nv, constraints = row, scenarios = M)
}

#' The rolling loop with the scenario MIP inside: in each state, the belief is the beta-binomial
#' count, and this year's planting comes from scenario_mip(). Solutions are kept, as in
#' rolling_policy()
scenario_policy <- function(problem, prior = problem$prior) {
  cache <- new.env(); stats <- new.env(); stats$solves <- 0; stats$seconds <- 0
  pol <- function(t, E, f) {
    key <- paste(t, E, f)
    hit <- cache[[key]]
    if (!is.null(hit)) return(hit)
    s <- problem$size[E + 1]
    established <- seq_len(problem$n) %in% plots_of(E, problem$n)
    r <- scenario_mip(problem$farm, established, t, problem$T, problem$crew, problem$w,
                      belief = c(prior[[1]] + s, prior[[2]] + f), rules = problem$rules)
    stats$solves <- stats$solves + 1; stats$seconds <- stats$seconds + r$seconds
    a <- action_index(problem, r$plant)
    assign(key, a, envir = cache)
    a
  }
  attr(pol, "stats") <- stats
  pol
}

# ---- 5. three baselines -------------------------------------------------------------------------

#' Do nothing: stay in sun coffee
nothing_policy <- function(problem) function(t, E, f) problem$nothing

#' Plan once and carry it out: the MIP's plan made at the start with the borrowed figure, followed
#' year by year whatever happens. Failed plots are not planted again
plan_once_policy <- function(problem, prior = problem$prior) {
  r <- ce_mip(problem$farm, rep(FALSE, problem$n), 1, problem$T, problem$crew, problem$w,
              prior[[1]] / sum(prior), problem$rules)
  schedule <- r$schedule
  # in the plan's own run no scheduled plot is shaded before its year; the check below only keeps
  # the exact evaluation, which visits every possible state, from planting a shaded plot again
  pol <- function(t, E, f) action_index(problem, setdiff(schedule[[t]], plots_of(E, problem$n)))
  attr(pol, "schedule") <- schedule
  pol
}

#' A rule of thumb, as an extension worker's spreadsheet might give it. Each plot is costed on its
#' own: the borrowed rate times the yearly gain of shading that plot alone times the years it would
#' act if it established in year 1, minus its cost. Plots worth it are ranked by that net value.
#' Pilot the first in year 1; afterwards, plant the next two not yet shaded (failed plots go back on
#' the list) while at least half of all plantings so far have established, and nothing once fewer
#' have
rule_policy <- function(problem, prior = problem$prior) {
  singles <- problem$gain[1 + bitwShiftL(1L, 0:(problem$n - 1))]
  net <- prior[[1]] / sum(prior) * singles * sum(problem$w) - problem$farm$cost_shade
  rank <- order(-net, seq_len(problem$n))
  rank <- rank[net[rank] > 0]
  function(t, E, f) {
    s <- problem$size[E + 1]
    free <- rank[!rank %in% plots_of(E, problem$n)]
    if (length(free) == 0) return(problem$nothing)
    if (t == 1 || s + f == 0) return(action_index(problem, free[1]))     # no record yet: pilot
    if (s / (s + f) >= 0.5) action_index(problem, head(free, problem$crew)) else problem$nothing
  }
}

# ---- 6. tabular Q-learning ----------------------------------------------------------------------

#' Q-learning on the farm's simulator. Each episode draws a rate from `sim_prior`, then plays the
#' four action years; after each year the table entry Q[year, set, failures, action] moves towards
#' what was earned plus the best entry of the next state. Exploration: a random action with chance
#' epsilon, which falls from 1 to 0.05 over the first half of training. Step size 1 / visits^0.6.
#' memory = "no_failures" keeps no count of failures in the state. At each checkpoint the greedy
#' policy's exact expected value is computed under `eval_truth`
q_learning <- function(problem, episodes, seed, sim_prior = problem$prior, memory = "full",
                       checkpoints = integer(0), eval_truth = problem$prior) {
  set.seed(seed)
  T <- problem$T; M <- problem$M; FM <- problem$crew * T; nA <- length(problem$acts)
  Q <- array(0, c(T, M, FM + 1, nA)); N <- array(0L, c(T, M, FM + 1, nA))
  slot <- if (memory == "full") function(f) f + 1 else function(f) 1
  greedy <- function() {
    tab <- array(NA_integer_, c(T, M, FM + 1))
    for (t in seq_len(T)) for (E in 0:(M - 1)) for (f in 0:FM) if (state_possible(problem, t, E, f)) {
      va <- problem$valid[[E + 1]]
      tab[t, E + 1, f + 1] <- va[which.max(Q[t, E + 1, slot(f), va])]     # ties: the first, which plants least
    }
    tab
  }
  curve <- data.frame(episodes = integer(0), value = numeric(0))
  started <- proc.time()[["elapsed"]]
  for (e in seq_len(episodes)) {
    p <- stats::rbeta(1, sim_prior[[1]], sim_prior[[2]])
    epsilon <- max(0.05, 1 - e / (0.5 * episodes))
    E <- 0L; f <- 0L
    for (t in seq_len(T)) {
      va <- problem$valid[[E + 1]]; fs <- slot(f)
      a <- if (stats::runif(1) < epsilon) va[sample.int(length(va), 1)] else va[which.max(Q[t, E + 1, fs, va])]
      act <- problem$acts[[a]]
      ok <- stats::runif(act$k) < p
      E2 <- bitwOr(E, set_of(act$plots[ok])); f2 <- f + sum(!ok)
      reward <- -act$cost + problem$w[t] * problem$gain[E2 + 1]
      target <- reward + if (t < T) max(Q[t + 1, E2 + 1, slot(f2), problem$valid[[E2 + 1]]]) else 0
      N[t, E + 1, fs, a] <- N[t, E + 1, fs, a] + 1L
      Q[t, E + 1, fs, a] <- Q[t, E + 1, fs, a] + (target - Q[t, E + 1, fs, a]) / N[t, E + 1, fs, a]^0.6
      E <- E2; f <- f2
    }
    if (e %in% checkpoints) {
      v <- policy_value(problem, table_policy(greedy()), eval_truth)
      curve <- rbind(curve, data.frame(episodes = e, value = v))
    }
  }
  seconds <- proc.time()[["elapsed"]] - started
  tab <- greedy()
  visits <- apply(N, c(1, 2, 3), sum)
  possible <- !is.na(tab)
  list(table = tab, curve = curve, seconds = seconds, Q = Q,
       states = sum(possible), unvisited = sum(possible & visits == 0),
       rarely = sum(possible & visits > 0 & visits < 10), memory = memory, seed = seed)
}

# ---- 7. common futures, and one future played out -----------------------------------------------

#' Futures shared by every policy: a true rate for each, one random number per plot and attempt
#' (attempt k on plot q establishes when U[future, q, k] < rate), and the trial's random numbers.
#' Every policy meets the same luck: common random numbers
make_futures <- function(problem, n_futures, truth, seed) {
  set.seed(seed)
  list(p = stats::rbeta(n_futures, truth[[1]], truth[[2]]),
       U = array(stats::runif(n_futures * problem$n * problem$T), c(n_futures, problem$n, problem$T)),
       trial = matrix(stats::runif(n_futures * problem$settings$trial_size), n_futures, problem$settings$trial_size))
}

#' Play one future with one policy. Returns the gain over sun coffee for the whole horizon, and the
#' year-by-year record (what was planted, what established, the failures so far)
play_future <- function(problem, policy, p, U) {
  E <- 0L; f <- 0L; tries <- integer(problem$n); gain <- 0
  log <- vector("list", problem$T)
  for (t in seq_len(problem$T)) {
    a <- policy(t, E, f); act <- problem$acts[[a]]
    ok <- logical(act$k)
    for (i in seq_len(act$k)) {
      q <- act$plots[i]; tries[q] <- tries[q] + 1L
      ok[i] <- U[q, tries[q]] < p
    }
    E2 <- bitwOr(E, set_of(act$plots[ok]))
    log[[t]] <- list(year = t, set_before = E, failures_before = f, planted = act$plots,
                     established = act$plots[ok], cost = act$cost)
    gain <- gain - act$cost + problem$w[t] * problem$gain[E2 + 1]
    E <- E2; f <- f + sum(!ok)
  }
  list(gain = gain, set = E, failures = f, plantings = sum(tries), log = log)
}

#' Gains of one policy over every future (the policy may be a function of the future, for the
#' planner who knows the rate)
play_all <- function(problem, policy, futures) {
  vapply(seq_along(futures$p), function(i) {
    pol <- if (is.function(policy) && identical(names(formals(policy)), "i")) policy(i) else policy
    play_future(problem, pol, futures$p[i], futures$U[i, , ])$gain
  }, numeric(1))
}

#' The numbers reported for a policy: mean gain, regret against a planner who knows the rate, the
#' chance of ending below sun coffee, the chance of losing more than $1,000 (a trial's fee alone is
#' a small loss, so the first measure flatters no policy that buys one), and the mean of the worst
#' tenth of futures
summarise_gains <- function(gain, known) {
  worst <- sort(gain)[seq_len(ceiling(0.1 * length(gain)))]
  c(mean = mean(gain), se = stats::sd(gain) / sqrt(length(gain)), regret = mean(known - gain),
    chance_of_loss = mean(gain < -1e-9), chance_big_loss = mean(gain < -1), worst_tenth = mean(worst))
}

# ---- 8. a trial before planting starts ----------------------------------------------------------

#' The chance that x of n test patches establish, under the belief Beta(a, b): beta-binomial
trial_probs <- function(n, prior) {
  x <- 0:n
  choose(n, x) * exp(lbeta(prior[[1]] + x, prior[[2]] + n - x) - lbeta(prior[[1]], prior[[2]]))
}

#' The value of the trial's information to a way of deciding: average, over what the trial could
#' show, of the value of deciding with the updated belief, minus the value of deciding without it.
#' value_given(prior) returns the value of deciding under that belief
trial_evsi <- function(n, prior, value_given) {
  px <- trial_probs(n, prior)
  v <- vapply(0:n, function(x) value_given(c(a = prior[[1]] + x, b = prior[[2]] + n - x)), numeric(1))
  list(evsi = sum(px * v) - value_given(prior), px = px, values = v)
}

# ---- 9. the lag as an unknown too (added 29 November 2026; nothing above changed) --------------

#' The lags the farm thinks possible, and its belief about them: a range invented for the lab, with
#' each of 2, 4, 6, 8 and 10 years given the same chance
LOOPS_LAGS <- list(lags = c(2, 4, 6, 8, 10), prior = rep(1 / 5, 5))

#' The belief about the lag at the start of year t. t0 is the year in which anything first
#' established (0 if nothing has); code is the index of the lag once it has been seen (0 if not).
#' Trees that established in year t0 act from year t0 + lag, so by the start of year t the farm has
#' seen them act if t0 + lag <= t - 1: until then, only lags longer than t - 1 - t0 remain
lag_belief <- function(lags, lag_prior, t, t0, code) {
  if (code > 0) return(as.numeric(seq_along(lags) == code))
  ok <- if (t0 == 0) rep(TRUE, length(lags)) else lags > (t - 1) - t0
  if (!any(ok)) return(NULL)
  b <- lag_prior * ok
  b / sum(b)
}

#' Backward induction with two unknowns: the establishment rate (believed Beta(rate_prior), or
#' known to be p_known) and the lag (believed lag_prior over lags). The state is (year t, set E,
#' failures f, first establishment year t0, lag seen or not). Each year's income is weighted by the
#' year weights of every lag still possible, so planning uses the expected weights, and the belief
#' about the lag moves only when the first shaded plot starts to act. choose(t, E, f, t0, code, bel)
#' evaluates a fixed policy instead of the best one
solve_joint <- function(problem, lags, lag_prior, rate_prior = NULL, p_known = NULL, choose = NULL) {
  T <- problem$T; M <- problem$M; nL <- length(lags)
  W <- sapply(lags, function(L) year_weights(problem$horizon, T, L))          # year by lag
  track_f <- is.null(p_known); FM <- if (track_f) problem$crew * T else 0
  V <- array(0, c(T + 1, M, FM + 1, T + 1, nL + 1))
  policy <- array(NA_integer_, c(T, M, FM + 1, T + 1, nL + 1))
  for (t in T:1) for (E in 0:(M - 1)) {
    s <- problem$size[E + 1]
    if (s > problem$crew * (t - 1)) next
    for (f in 0:(if (track_f) problem$crew * (t - 1) - s else 0)) for (t0 in 0:(t - 1)) for (code in 0:nL) {
      if (t0 == 0 && (code > 0 || E != 0)) next                               # nothing established yet
      if (t0 > 0 && E == 0) next
      bel <- lag_belief(lags, lag_prior, t, t0, code)
      if (is.null(bel)) next
      li <- which(bel > 0)
      cand <- if (is.null(choose)) problem$valid[[E + 1]] else choose(t, E, f, t0, code, bel)
      best <- -Inf; arg <- NA_integer_
      for (i in cand) {
        a <- problem$acts[[i]]
        pa <- if (track_f) exp(lbeta(rate_prior[[1]] + s + a$j, rate_prior[[2]] + f + a$k - a$j) - lbeta(rate_prior[[1]] + s, rate_prior[[2]] + f))
              else p_known^a$j * (1 - p_known)^(a$k - a$j)
        val <- -a$cost
        for (o in seq_along(a$outcomes)) {
          E2 <- bitwOr(E, a$outcomes[o]); t02 <- if (t0 == 0 && E2 != 0) t else t0
          f2 <- if (track_f) f + a$k - a$j[o] else 0
          code2 <- if (code > 0) rep(code, length(li)) else if (t02 > 0) ifelse(lags[li] <= t - t02, li, 0) else rep(0, length(li))
          val <- val + pa[o] * sum(bel[li] * (W[t, li] * problem$gain[E2 + 1] + V[cbind(t + 1, E2 + 1, f2 + 1, t02 + 1, code2 + 1)]))
        }
        if (val > best + 1e-12) { best <- val; arg <- i }
      }
      V[t, E + 1, f + 1, t0 + 1, code + 1] <- best
      policy[t, E + 1, f + 1, t0 + 1, code + 1] <- arg
    }
  }
  list(V = V, policy = policy, value = V[1, 1, 1, 1, 1])
}

#' The rolling loops when both are unknown: each year, plan with the expected year weights under
#' today's belief about the lag and with today's estimate of the rate (the beta-binomial count),
#' using the plain MIP (kind = "mip") or the scenario MIP (kind = "scenario"). Returns a choose()
#' for solve_joint(); solutions are kept per situation
joint_rolling_choose <- function(problem, lags, rate_prior, kind = "mip") {
  W <- sapply(lags, function(L) year_weights(problem$horizon, problem$T, L))
  cache <- new.env()
  function(t, E, f, t0, code, bel) {
    key <- paste(t, E, f, t0, code)
    hit <- cache[[key]]
    if (!is.null(hit)) return(hit)
    wbar <- as.numeric(W %*% bel)
    s <- problem$size[E + 1]
    established <- seq_len(problem$n) %in% plots_of(E, problem$n)
    plant <- if (kind == "mip") {
      ce_mip(problem$farm, established, t, problem$T, problem$crew, wbar, rate_estimate(s, f, rate_prior), problem$rules)$schedule[[1]]
    } else {
      scenario_mip(problem$farm, established, t, problem$T, problem$crew, wbar, belief = c(rate_prior[[1]] + s, rate_prior[[2]] + f),
                   rules = problem$rules)$plant
    }
    a <- action_index(problem, plant)
    assign(key, a, envir = cache)
    a
  }
}

# ---- 10. a forest action as well as shade (added 29 November 2026; nothing above changed) -------

#' The farm with a second action: restore a coffee plot to forest. Forest trees establish or fail
#' with the same unknown rate as shade trees (same nursery, same site). A forested plot shelters
#' twice as many natural enemies as a shaded one but grows no coffee, so it gives up its income;
#' it costs the plot's cost_forest. Each plot is now sun coffee (0), shaded (1) or forest (2), so the
#' sets become 3^n status codes: code = sum over plots of status * 3^(plot - 1)
forest_problem <- function(settings = LOOPS_SETTINGS, farm = loops_farm(settings), rules = coffee_rules) {
  n <- nrow(farm); M <- 3^n
  status <- as.matrix(expand.grid(rep(list(0:2), n)))                  # row m + 1 is code m
  base <- coffee_score(farm, rep("keep", n), rules)$income
  can_shade <- farm$now == "coffee"
  gain <- vapply(seq_len(M), function(m) {                                 # open land cannot be shaded:
    if (any(status[m, ] == 1 & !can_shade)) return(NA_real_)              # those statuses never arise
    coffee_score(farm, c("keep", "shade", "forest")[status[m, ] + 1], rules)$income - base
  }, numeric(1))
  pow <- 3^(0:(n - 1))
  acts <- list(list(plots = integer(0), type = integer(0), k = 0, cost = 0, outcomes = 0, j = 0))
  pick <- function(plots, type) {
    k <- length(plots); outcomes <- integer(0); j <- integer(0)
    for (m in 0:(2^k - 1)) { took <- bitwAnd(m, bitwShiftL(1L, 0:(k - 1))) > 0; outcomes <- c(outcomes, sum(type[took] * pow[plots[took]])); j <- c(j, sum(took)) }
    list(plots = plots, type = type, k = k, cost = sum(ifelse(type == 1, farm$cost_shade[plots], farm$cost_forest[plots])),
         outcomes = outcomes, j = j)
  }
  for (k in seq_len(settings$crew)) for (pl in utils::combn(n, k, simplify = FALSE)) {
    types <- as.matrix(expand.grid(rep(list(1:2), k)))
    for (r in seq_len(nrow(types))) if (all(types[r, ] == 2 | can_shade[pl])) acts[[length(acts) + 1]] <- pick(pl, as.integer(types[r, ]))
  }
  sun <- status == 0
  valid <- lapply(seq_len(M), function(m) which(vapply(acts, function(a) all(sun[m, a$plots]), logical(1))))
  list(farm = farm, n = n, M = M, T = settings$action_years, crew = settings$crew, horizon = settings$horizon, lag = settings$lag,
       w = year_weights(settings$horizon, settings$action_years, settings$lag), gain = gain, status = status,
       size = rowSums(status > 0), acts = acts, valid = valid, prior = settings$prior, rules = rules, settings = settings)
}

#' Backward induction for the farm with forest, the rate believed Beta(prior): the same Bellman
#' equation as solve_pomdp(), over status codes instead of sets
solve_forest <- function(fp, prior = fp$prior) {
  T <- fp$T; M <- fp$M; FM <- fp$crew * T
  V <- array(0, c(T + 1, M, FM + 1)); policy <- array(NA_integer_, c(T, M, FM + 1)); states <- 0
  for (t in T:1) for (m in 0:(M - 1)) {
    s <- fp$size[m + 1]
    if (s > fp$crew * (t - 1) || is.na(fp$gain[m + 1])) next              # too many plantings, or shade on open land
    for (f in 0:(fp$crew * (t - 1) - s)) {
      states <- states + 1
      best <- -Inf; arg <- NA_integer_
      for (i in fp$valid[[m + 1]]) {
        a <- fp$acts[[i]]
        pr <- exp(lbeta(prior[[1]] + s + a$j, prior[[2]] + f + a$k - a$j) - lbeta(prior[[1]] + s, prior[[2]] + f))
        m2 <- m + a$outcomes; f2 <- f + a$k - a$j
        val <- -a$cost + sum(pr * (fp$w[t] * fp$gain[m2 + 1] + V[cbind(t + 1, m2 + 1, f2 + 1)]))
        if (val > best + 1e-12) { best <- val; arg <- i }
      }
      V[t, m + 1, f + 1] <- best; policy[t, m + 1, f + 1] <- arg
    }
  }
  list(V = V, policy = policy, value = V[1, 1, 1], states = states)
}
