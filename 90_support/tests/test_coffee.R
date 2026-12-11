# =================================================================================================
# test_coffee.R — guard for 90_support/R/coffee.R, the toy coffee landscape of several frozen pages
# =================================================================================================
# USAGE   Rscript 90_support/tests/test_coffee.R        (from the course folder; a few seconds)
# WHY     Module pages are frozen: an edit to 90_support/R/coffee.R would change what lab D3 computes
#         without re-running its checks. This script re-derives the numbers stored in
#         90_support/data/sim/d3_coffee.json and stops if any has moved. If it fails after a deliberate
#         change, re-run 90_support/R/simulations/d3_coffee.R and render with
#         Rscript 90_support/tools/render.R --fresh
# =================================================================================================

suppressPackageStartupMessages(source("90_support/R/course_helpers.R"))
source("90_support/R/coffee.R")

stored <- jsonlite::fromJSON(file.path("90_support", "data", "sim", "d3_coffee.json"), simplifyVector = TRUE)
land   <- make_coffee_landscape(seed = stored$seed, n_side = stored$n_side)
fails  <- character(0)
check  <- function(name, ok) if (!isTRUE(ok)) fails <<- c(fails, name)
same   <- function(a, b) isTRUE(all.equal(a, b, tolerance = 1e-9))

check("the landscape is the stored one",
      same(land$value, stored$plots$value) && same(land$damage, stored$plots$damage) &&
      identical(land$now, stored$plots$now) && same(land$cost_forest, stored$plots$cost_forest))
check("the rules are the stored ones", same(unlist(coffee_rules), unlist(stored$rules[names(coffee_rules)])))

for (key in c("best", "cheaper")) {
  budget <- if (key == "best") stored$budget else stored$smaller
  r <- solve_coffee(land, budget)
  s <- coffee_score(land, stored$plans[[key]])
  check(paste(key, "solves to optimality"), r$status == "Optimal")
  check(paste(key, "best value unchanged"), same(r$value, stored$solver_values[[key]]))
  check(paste(key, "stored plan still scores the stored income"), same(s$income, stored$scores[[key]]$income))
  check(paste(key, "stored plan within budget"), s$cost <= budget + 1e-9)
  check(paste(key, "solver value equals the score of its own plan"), same(coffee_score(land, r$plan)$income, r$value))
}
check("doing nothing scores the stored income", same(coffee_score(land, rep("keep", nrow(land)))$income, stored$scores$nothing$income))

if (length(fails)) {
  cat("FAILED:\n", paste0("  - ", fails, "\n"), sep = "")
  quit(status = 1)
}
cat("coffee.R: all checks passed\n")
