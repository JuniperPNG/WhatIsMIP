# =================================================================================================
# coffee.R — the toy coffee landscape shared by lab D3 and the modules built on it
# =================================================================================================
# USAGE    source("90_support/R/course_helpers.R"); source("90_support/R/coffee.R")
# CONTENTS 1. the landscape: plots, what each is now, and what each action costs and gives
#          2. the neighbour effect: module C1's kernel and cap, as a table of plot pairs
#          3. scoring a plan in plain R: the reference that every model is checked against
#          4. the same model as a matrix for HiGHS
# THE TOY  Every plot is coffee or open land now. Each plot gets exactly one action:
#            keep    leave it as it is
#            shade   plant shade trees in the coffee (coffee plots only)
#            forest  restore it to forest (open land, or coffee taken out of production)
#          Coffee earns its value minus what the berry borer takes. Forest and shade shelter the
#          birds and ants that eat the borer, so they remove part of the loss in coffee nearby,
#          less with distance (the kernel), up to a cap. Shade trees take a tenth of a plot's value
#          each year. Actions cost money once; the budget limits the total. The objective is the
#          yearly income of the whole landscape.
# RULE     Pages are frozen, so a function here is never changed in place once a page uses it.
#          New needs go in new functions with their own seeds. After any edit to this file run
#          Rscript 90_support/tests/test_coffee.R, which pins the numbers lab D3 quotes.
# DATA     All invented. The kernel and cap are the numbers of module C1.
# =================================================================================================

coffee_actions <- c("keep", "shade", "forest")

coffee_rules <- list(
  e0 = 0.35,            # share of borer damage removed in coffee right beside forest
  phi = 1.5,            # how fast that fades, in plot widths
  radius = 3,           # no effect beyond this distance
  cap = 0.5,            # biocontrol removes at most half of the damage, however much habitat is near
  shade_habitat = 0.5,  # a shaded coffee plot shelters half as many natural enemies as forest
  shade_loss = 0.1      # shade trees take this share of the plot's value each year
)

# ==== 1. the landscape ===========================================================================

#' A square landscape of plots, each coffee or open land, with what each action costs and gives.
#' value       $1,000 a year the coffee would earn with no borer (0 on open land)
#' damage      share of that value the borer takes when nothing protects the plot
#' cost_shade  $1,000 to plant shade trees (coffee plots only; NA on open land)
#' cost_forest $1,000 to restore the plot to forest
make_coffee_landscape <- function(seed = 3, n_side = 10, coffee_share = 0.55) {
  if (n_side < 2) stop("FAIL-FAST: n_side must be at least 2.", call. = FALSE)
  set.seed(seed)
  g <- expand.grid(col = seq_len(n_side), row = seq_len(n_side))
  g$id <- seq_len(nrow(g))
  n <- nrow(g)
  bump <- function(k) {      # a smooth random surface, as in module C1
    cx <- runif(k, 1, n_side); cy <- runif(k, 1, n_side); w <- rnorm(k)
    rowSums(sapply(seq_len(k), function(j) w[j] * exp(-((g$col - cx[j])^2 + (g$row - cy[j])^2) / (n_side - 1))))
  }
  s1 <- bump(6); s2 <- bump(6); s3 <- bump(6)
  z <- function(s) if (stats::sd(s) > 0) (s - mean(s)) / stats::sd(s) else s * 0
  coffee <- s1 > stats::quantile(s1, 1 - coffee_share)
  g$now         <- ifelse(coffee, "coffee", "open")
  g$value       <- ifelse(coffee, round(pmax(3, 8 + 2.5 * z(s2) + stats::rnorm(n, 0, 0.7)), 1), 0)
  g$damage      <- ifelse(coffee, round(pmin(0.45, pmax(0.1, 0.25 + 0.08 * z(s3))), 2), 0)
  g$cost_shade  <- ifelse(coffee, round(stats::runif(n, 0.8, 1.6), 1), NA)
  g$cost_forest <- round(pmax(1.5, 3.5 + 0.9 * z(-s2) + stats::rnorm(n, 0, 0.4)), 1)
  g
}

# ==== 2. the neighbour effect ====================================================================

#' Plot-by-plot table K: K[p, q] is the share of plot p's borer damage removed by forest on plot q
#' (shade counts for coffee_rules$shade_habitat of that). The diagonal is the effect of a plot on
#' itself, which only shade can use: a plot restored to forest grows no coffee to protect.
coffee_kernel <- function(land, rules = coffee_rules) {
  d <- sqrt(outer(land$col, land$col, "-")^2 + outer(land$row, land$row, "-")^2)
  K <- ifelse(d <= rules$radius, rules$e0 * exp(-d / rules$phi), 0)
  dimnames(K) <- NULL
  K
}

# ==== 3. scoring a plan ==========================================================================

#' Score a plan: one action per plot, as a character vector in the order of land$id.
#' Returns the yearly income, the money spent and what makes them up. This is the reference: every
#' model of the landscape, in any package, must give a plan whose value equals this score.
coffee_score <- function(land, plan, rules = coffee_rules) {
  if (length(plan) != nrow(land)) stop("FAIL-FAST: one action per plot is needed.", call. = FALSE)
  if (!all(plan %in% coffee_actions)) stop("FAIL-FAST: unknown action in the plan.", call. = FALSE)
  coffee <- land$now == "coffee"
  if (any(plan == "shade" & !coffee)) stop("FAIL-FAST: only coffee plots can be shaded.", call. = FALSE)
  habitat  <- ifelse(plan == "forest", 1, ifelse(plan == "shade", rules$shade_habitat, 0))
  growing  <- coffee & plan != "forest"                          # plots still in coffee
  raw      <- as.numeric(coffee_kernel(land, rules) %*% habitat)  # effects simply added up
  share    <- ifelse(growing, pmin(rules$cap, raw), 0)            # what the cap allows
  base     <- ifelse(growing, land$value * (1 - land$damage), 0)  # income with no biocontrol
  shade    <- ifelse(plan == "shade", rules$shade_loss * land$value, 0)
  saved    <- land$value * land$damage * share                   # borer loss removed
  cost     <- sum(ifelse(plan == "shade", land$cost_shade, 0), na.rm = TRUE) +
              sum(ifelse(plan == "forest", land$cost_forest, 0))
  list(income = sum(base) - sum(shade) + sum(saved), cost = cost,
       base = sum(base), shade_loss = sum(shade), saved = sum(saved),
       share = share, counts = table(factor(plan, levels = coffee_actions)))
}

# ==== 4. the model as a matrix ===================================================================

#' The model as numbers for HiGHS (the course helper solve_model()).
#' Variables: x[p, a] for every plot p and action a (plot by plot: keep, shade, forest), then s[p],
#' the share of borer damage removed, for every coffee plot.
#' neighbours = FALSE leaves the neighbour effect out (s is fixed at zero): the model then sees only
#' what each plot does for itself. min_forest asks for at least that many plots of forest.
coffee_model <- function(land, budget, rules = coffee_rules, neighbours = TRUE, min_forest = 0) {
  n  <- nrow(land); na <- length(coffee_actions)
  cp <- which(land$now == "coffee"); nc <- length(cp)
  xi <- function(p, a) (p - 1) * na + match(a, coffee_actions)    # column of x[p, a]
  si <- function(k) n * na + k                                    # column of s for the k-th coffee plot
  nv <- n * na + nc
  base <- land$value * (1 - land$damage)
  obj <- numeric(nv)
  obj[xi(cp, "keep")]  <- base[cp]
  obj[xi(cp, "shade")] <- base[cp] - rules$shade_loss * land$value[cp]
  obj[si(seq_len(nc))] <- land$value[cp] * land$damage[cp]
  K <- coffee_kernel(land, rules)
  rows <- list(); lhs <- c(); rhs <- c()
  add <- function(coefs, lo, hi) { rows[[length(rows) + 1]] <<- coefs; lhs <<- c(lhs, lo); rhs <<- c(rhs, hi) }
  for (p in seq_len(n)) {                                         # exactly one action per plot
    v <- numeric(nv); v[xi(p, coffee_actions)] <- 1; add(v, 1, 1)
  }
  for (k in seq_len(nc)) {
    p <- cp[k]
    v <- numeric(nv); v[si(k)] <- 1                               # s_p <= sum_q K[p, q] h_q
    v[xi(seq_len(n), "shade")]  <- -rules$shade_habitat * K[p, ]
    v[xi(seq_len(n), "forest")] <- -K[p, ]
    add(v, -Inf, 0)
    v <- numeric(nv); v[si(k)] <- 1                               # s_p <= cap (x_keep + x_shade)
    v[xi(p, c("keep", "shade"))] <- -rules$cap
    add(v, -Inf, 0)
  }
  v <- numeric(nv)                                                # the budget
  v[xi(cp, "shade")] <- land$cost_shade[cp]
  v[xi(seq_len(n), "forest")] <- land$cost_forest
  add(v, -Inf, budget)
  if (min_forest > 0) { v <- numeric(nv); v[xi(seq_len(n), "forest")] <- 1; add(v, min_forest, Inf) }
  upper <- rep(1, nv)
  upper[xi(which(land$now != "coffee"), "shade")] <- 0            # only coffee can be shaded
  upper[si(seq_len(nc))] <- if (neighbours) rules$cap else 0
  list(obj = obj, A = do.call(rbind, rows), lhs = lhs, rhs = rhs, upper = upper,
       types = c(rep("I", n * na), rep("C", nc)), n = n, coffee = cp, xi = xi, si = si)
}

#' Solve the matrix model with HiGHS and read the plan back as one action per plot.
solve_coffee <- function(land, budget, rules = coffee_rules, neighbours = TRUE, min_forest = 0,
                         time_limit = 60) {
  m <- coffee_model(land, budget, rules, neighbours, min_forest)
  r <- solve_model(m$obj, m$A, m$lhs, m$rhs, maximum = TRUE, types = m$types, lower = 0,
                   upper = m$upper, time_limit = time_limit, rel_gap = 0)
  if (!r$status %in% c("Optimal")) return(list(status = r$status, plan = NULL, value = NA, model = m))
  x <- matrix(r$x[seq_len(m$n * length(coffee_actions))] > 0.5, ncol = length(coffee_actions), byrow = TRUE)
  plan <- coffee_actions[apply(x, 1, which)]
  list(status = r$status, plan = plan, value = r$value, gap = r$gap, nodes = r$nodes,
       seconds = r$seconds, model = m)
}

# ==== 5. borer years (added for lab D7; changes nothing above) ===================================

#' Plausible borer damage for n years: a table with one row per plot and one column per year.
#' Each year has its own strength (mostly near usual, now and then an outbreak) and its own
#' smooth pattern across the landscape, so neighbouring plots tend to be hit alike.
coffee_scenarios <- function(land, n = 30, seed = 7, outbreak_chance = 0.15) {
  set.seed(seed)
  coffee <- land$now == "coffee"
  n_side <- max(land$col)
  out <- sapply(seq_len(n), function(k) {
    strength <- if (stats::runif(1) < outbreak_chance) stats::runif(1, 1.6, 2.2) else exp(stats::rnorm(1, -0.05, 0.25))
    cx <- stats::runif(3, 1, n_side); cy <- stats::runif(3, 1, n_side); w <- stats::rnorm(3, 0, 0.35)
    pattern <- rowSums(sapply(1:3, function(j) w[j] * exp(-((land$col - cx[j])^2 + (land$row - cy[j])^2) / (n_side - 1))))
    ifelse(coffee, pmin(0.9, land$damage * strength * exp(pattern)), 0)
  })
  colnames(out) <- paste0("year_", seq_len(n))
  out
}