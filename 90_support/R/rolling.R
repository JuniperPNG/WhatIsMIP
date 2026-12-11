# =================================================================================================
# rolling.R — lab D8's coffee landscape over several years: act in instalments, re-plan as you learn
# =================================================================================================
# USAGE    source("90_support/R/course_helpers.R"); source("90_support/R/coffee.R");
#          source("90_support/R/rolling.R")
# CONTENTS multi_year_model(): lab D3's model stretched over action years and income years
#          decode_years(): the year in which each plot gets its action (0 = never)
#          true_income(): what a set of dated actions earns over the horizon on a given damage map
# THE TOY  Money arrives in instalments, one budget per action year. An action paid in year t
#          works from year t + 1 on: shade and forest shelter natural enemies from then, shade
#          takes its tenth of the coffee from then, and coffee turned to forest earns nothing from
#          then. Each plot gets at most one action over the whole programme. The objective is the
#          total income of the landscape over the income years.
# RULE     As for 90_support/R/coffee.R: never change a function in place once a page uses it.
# =================================================================================================

#' Variables: x[p, a, t] for every plot p, action a in (shade, forest) and action year t, then
#' s[p, y] for every coffee plot p and income year y (the share of borer loss removed in year y).
#' done: a vector of action years by plot for actions already taken (0 = none), with the action in
#' done_action; those are fixed by bounds, everything else is free.
multi_year_model <- function(land, damage, budgets, horizon, rules = coffee_rules,
                             done = rep(0, nrow(land)), done_action = rep("", nrow(land))) {
  n <- nrow(land); T <- length(budgets); acts <- c("shade", "forest")
  cp <- which(land$now == "coffee"); nc <- length(cp)
  xi <- function(p, a, t) ((t - 1) * n + (p - 1)) * 2 + match(a, acts)           # column of x[p, a, t]
  si <- function(k, y) 2 * n * T + (y - 1) * nc + k                               # column of s for coffee plot k, year y
  nv <- 2 * n * T + nc * horizon
  base <- land$value * (1 - damage); risk <- land$value * damage
  K <- coffee_kernel(land, rules)
  obj <- numeric(nv)
  # income year y: base everywhere still in coffee, minus shade's toll, plus loss removed
  for (y in seq_len(horizon)) {
    obj[si(seq_len(nc), y)] <- obj[si(seq_len(nc), y)] + risk[cp]
    for (t in seq_len(T)) if (t < y) {
      obj[xi(cp, "forest", t)] <- obj[xi(cp, "forest", t)] - base[cp]                   # coffee gone
      obj[xi(cp, "shade", t)]  <- obj[xi(cp, "shade", t)] - rules$shade_loss * land$value[cp]
    }
  }
  rows <- list(); lhs <- c(); rhs <- c()
  add <- function(v, lo, hi) { rows[[length(rows) + 1]] <<- v; lhs <<- c(lhs, lo); rhs <<- c(rhs, hi) }
  for (p in seq_len(n)) {                                                         # at most one action, ever
    v <- numeric(nv); for (t in seq_len(T)) v[xi(p, acts, t)] <- 1; add(v, 0, 1)
  }
  for (k in seq_len(nc)) for (y in seq_len(horizon)) {
    p <- cp[k]
    v <- numeric(nv); v[si(k, y)] <- 1                                            # habitat paid before year y
    for (t in seq_len(T)) if (t < y) {
      v[xi(seq_len(n), "shade", t)]  <- -rules$shade_habitat * K[p, ]
      v[xi(seq_len(n), "forest", t)] <- -K[p, ]
    }
    add(v, -Inf, 0)
    v <- numeric(nv); v[si(k, y)] <- 1                                            # cap, and no coffee no protection
    for (t in seq_len(T)) if (t < y) v[xi(p, "forest", t)] <- rules$cap
    add(v, -Inf, rules$cap)
  }
  for (t in seq_len(T)) {                                                         # one budget per action year
    v <- numeric(nv)
    v[xi(cp, "shade", t)] <- land$cost_shade[cp]
    v[xi(seq_len(n), "forest", t)] <- land$cost_forest
    add(v, -Inf, budgets[t])
  }
  lower <- rep(0, nv); upper <- rep(1, nv)
  for (t in seq_len(T)) upper[xi(which(land$now != "coffee"), "shade", t)] <- 0   # only coffee can be shaded
  upper[(2 * n * T + 1):nv] <- rules$cap
  for (p in which(done > 0)) {                                                    # actions already taken
    for (t in seq_len(T)) for (a in acts) { lower[xi(p, a, t)] <- 0; upper[xi(p, a, t)] <- 0 }
    lower[xi(p, done_action[p], done[p])] <- 1; upper[xi(p, done_action[p], done[p])] <- 1
  }
  constant <- horizon * sum(base[cp])                                              # income if nothing is ever done
  list(obj = obj, A = do.call(rbind, rows), lhs = lhs, rhs = rhs, lower = lower, upper = upper,
       types = c(rep("I", 2 * n * T), rep("C", nc * horizon)), constant = constant, n = n, T = T, xi = xi)
}

#' Read a solution back: for each plot, the year of its action (0 = none) and which action.
decode_years <- function(m, x) {
  year <- rep(0, m$n); action <- rep("", m$n)
  for (t in seq_len(m$T)) for (a in c("shade", "forest")) {
    on <- x[m$xi(seq_len(m$n), a, t)] > 0.5
    year[on] <- t; action[on] <- a
  }
  list(year = year, action = action)
}

#' Total income over the horizon of dated actions, scored in plain R on a given damage map.
true_income <- function(land, damage, year, action, horizon, rules = coffee_rules) {
  l <- land; l$damage <- damage
  sum(vapply(seq_len(horizon), function(y) {
    plan <- ifelse(year > 0 & year < y, action, "keep")
    coffee_score(l, plan, rules)$income
  }, numeric(1)))
}
