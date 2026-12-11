# =================================================================================================
# d3_coffee.R — lab D3's toy coffee landscape and its best plans, stored for the figure and tests
# =================================================================================================
# ROLE     Solves the landscape of 90_support/R/coffee.R at two budgets and stores the landscape, the
#          neighbour-effect table and both plans with their scores. The lab's interactive map
#          reads this file, and 90_support/tests/test_widgets.js checks that the map's arithmetic
#          gives the same scores as R. The lab re-solves and stops if the stored file no longer
#          matches.
# USAGE    Rscript 90_support/R/simulations/d3_coffee.R        (from the course folder; a few seconds)
# OUTPUT   90_support/data/sim/d3_coffee.json
# =================================================================================================

source("90_support/R/course_helpers.R")
source("90_support/R/coffee.R")

seed <- 3; n_side <- 10; budget <- 15; smaller <- 10
land <- make_coffee_landscape(seed = seed, n_side = n_side)
K    <- coffee_kernel(land)

best    <- solve_coffee(land, budget)
cheaper <- solve_coffee(land, smaller)
if (best$status != "Optimal" || cheaper$status != "Optimal") stop("FAIL-FAST: a plan did not solve to optimality.", call. = FALSE)

nothing <- rep("keep", nrow(land))
score_of <- function(plan) {
  s <- coffee_score(land, plan)
  list(income = s$income, cost = s$cost, base = s$base, saved = s$saved, shade_loss = s$shade_loss)
}

# for each plot q: the coffee plots p it protects, as [p, K[p, q]] with 0-based p (for JavaScript)
coffee_rows <- which(land$now == "coffee")
effects <- lapply(seq_len(nrow(land)), function(q) {
  ps <- coffee_rows[K[coffee_rows, q] > 0]
  lapply(ps, function(p) c(p - 1, K[p, q]))
})

out <- list(
  seed = seed, n_side = n_side, budget = budget, smaller = smaller,
  rules = coffee_rules,
  plots = lapply(seq_len(nrow(land)), function(i) list(
    id = land$id[i], col = land$col[i], row = land$row[i], now = land$now[i], value = land$value[i],
    damage = land$damage[i], cost_shade = if (is.na(land$cost_shade[i])) NULL else land$cost_shade[i],
    cost_forest = land$cost_forest[i])),
  effects = effects,
  plans = list(best = best$plan, cheaper = cheaper$plan),
  scores = list(best = score_of(best$plan), cheaper = score_of(cheaper$plan), nothing = score_of(nothing)),
  solver_values = list(best = best$value, cheaper = cheaper$value)
)
dir.create(file.path("90_support", "data", "sim"), showWarnings = FALSE)
writeLines(jsonlite::toJSON(out, auto_unbox = TRUE, digits = NA, null = "null"), file.path("90_support", "data", "sim", "d3_coffee.json"),
           useBytes = TRUE)
cat(sprintf("[d3] budget %d: income %.4f (solver %.4f); budget %d: income %.4f; nothing: %.4f\n",
            budget, out$scores$best$income, best$value, smaller, out$scores$cheaper$income, out$scores$nothing$income))
