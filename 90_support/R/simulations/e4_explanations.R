# =================================================================================================
# e4_explanations.R — why each plot of lab D3's best plan gets its action, in two kinds of answer
# =================================================================================================
# ROLE     Module E4's explanations for the best plan at $15,000.
#            override  for every plot: what the landscape would lose, in income a year, if that plot
#                      were forced to its best other action (re-solving everything else)
#            tipping   for every plot: by how much its own cost of restoration would have to change
#                      for the plan to give it a different action (a search by halving, re-solving
#                      each time): cheaper for a plot left as it is, dearer for a plot restored
#          Both are counterfactual explanations: what would have to be different for the answer to
#          be different. Every number comes from re-solving the model, never from rules of thumb.
# USAGE    Rscript 90_support/R/simulations/e4_explanations.R  (from the course folder; a few minutes)
# OUTPUT   90_support/data/sim/e4_explanations.json
# =================================================================================================

source("90_support/R/course_helpers.R")
source("90_support/R/coffee.R")

land   <- make_coffee_landscape(seed = 3, n_side = 10)
budget <- 15
best   <- solve_coffee(land, budget)

#' Best income when plot p is forced to `action` (others free).
forced <- function(p, action) {
  m <- coffee_model(land, budget)
  lower <- rep(0, length(m$obj))
  for (a in coffee_actions) m$upper[m$xi(p, a)] <- 0
  m$upper[m$xi(p, action)] <- 1; lower[m$xi(p, action)] <- 1
  r <- solve_model(m$obj, m$A, m$lhs, m$rhs, maximum = TRUE, types = m$types, lower = lower, upper = m$upper, rel_gap = 0)
  if (r$status == "Optimal") r$value else NA_real_
}

#' Does the best plan still give plot p action `a` when its restoration cost is `cost`?
keeps_action <- function(p, cost) {
  l <- land; l$cost_forest[p] <- cost
  identical(solve_coffee(l, budget)$plan[p], best$plan[p])
}

rows <- lapply(seq_len(nrow(land)), function(p) {
  now <- best$plan[p]
  options <- setdiff(if (land$now[p] == "coffee") coffee_actions else c("keep", "forest"), now)
  alt <- vapply(options, function(a) forced(p, a), numeric(1))
  override <- best$value - max(alt, na.rm = TRUE)
  # tipping point on the plot's own restoration cost, searched between 0 and 3 times its cost
  tip <- NA_real_
  c0 <- land$cost_forest[p]
  if (now == "forest") {                       # how much dearer before it is no longer restored?
    hi <- 3 * c0
    if (!keeps_action(p, hi)) { lo <- c0; for (k in 1:12) { mid <- (lo + hi) / 2; if (keeps_action(p, mid)) lo <- mid else hi <- mid }; tip <- hi }
  } else if (now == "keep") {                  # how much cheaper before it is restored?
    lo <- 0
    l <- land; l$cost_forest[p] <- 0
    if (solve_coffee(l, budget)$plan[p] == "forest") { hi <- c0; for (k in 1:12) { mid <- (lo + hi) / 2; l$cost_forest[p] <- mid; if (solve_coffee(l, budget)$plan[p] == "forest") lo <- mid else hi <- mid }; tip <- lo }
  }
  list(plot = p, now = land$now[p], action = now, best_other = options[which.max(alt)],
       override = override, cost_forest = c0, tipping_cost = tip)
})
out <- list(budget = budget, best = best$value, plan = best$plan, n_side = 10, plots = rows)
dir.create(file.path("90_support", "data", "sim"), showWarnings = FALSE)
writeLines(jsonlite::toJSON(out, auto_unbox = TRUE, digits = NA, na = "null"), file.path("90_support", "data", "sim", "e4_explanations.json"), useBytes = TRUE)
cat("[e4] explanations for", length(rows), "plots\n")
