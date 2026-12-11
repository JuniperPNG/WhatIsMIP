# =================================================================================================
# b13_two_stage.R — module B13's restoration problem, solved by HiGHS for a grid of settings
# =================================================================================================
# ROLE     Plant x hectares now at c1 a hectare. Establishment is uncertain: dry, normal or wet year,
#          with rates s and probabilities p. Next year any shortfall against the D hectares required
#          is replanted at c2 a hectare, which always establishes (the recourse). The stochastic
#          programme chooses x for the least expected cost. Stored for each setting: the stochastic
#          solution (RP), the plan for the average year and its expected cost (EEV), and the cost
#          with perfect foresight (WS). 90_support/tests/test_widgets.js checks the figure against
#          these.
# USAGE    Rscript 90_support/R/simulations/b13_two_stage.R  (from the course folder; a few seconds)
# OUTPUT   90_support/data/sim/b13_two_stage.json
# =================================================================================================

source("90_support/R/course_helpers.R")

D <- 100; c1 <- 1; s <- c(dry = 0.4, normal = 0.7, wet = 0.9)

#' The deterministic equivalent: variables x, then y for each scenario.
solve_sp <- function(p, c2) {
  S <- length(s)
  A <- cbind(s, diag(S))                                     # s_k x + y_k >= D
  r <- solve_model(obj = c(c1, p * c2), A = A, lhs = rep(D, S), rhs = rep(Inf, S),
                   maximum = FALSE, types = "C", lower = 0, upper = Inf)
  if (r$status != "Optimal") stop("FAIL-FAST: ", r$status, call. = FALSE)
  list(x = r$x[1], cost = r$value)
}
cost_of <- function(x, p, c2) c1 * x + sum(p * c2 * pmax(0, D - s * x))

cases <- list()
for (p_dry in c(0.1, 0.2, 0.3, 0.4, 0.5)) for (c2 in c(1.5, 2, 3, 5)) {
  p <- c(p_dry, (1 - p_dry) * 0.6, (1 - p_dry) * 0.4)        # normal and wet share the rest, 3 to 2
  rp <- solve_sp(p, c2)
  x_ev <- D / sum(p * s)                                      # plan for the average rate
  ws <- sum(p * pmin(c1 * D / s, c2 * D))                     # knowing the year: plant just enough now, or wait and replant
  cases[[length(cases) + 1]] <- list(p = p, c2 = c2, rp = rp$cost, x_rp = rp$x, x_ev = x_ev,
                                     eev = cost_of(x_ev, p, c2), ws = ws)
}
out <- list(D = D, c1 = c1, s = unname(s), cases = cases)
dir.create(file.path("90_support", "data", "sim"), showWarnings = FALSE)
writeLines(jsonlite::toJSON(out, auto_unbox = TRUE, digits = NA), file.path("90_support", "data", "sim", "b13_two_stage.json"), useBytes = TRUE)
cat("[b13] solved", length(cases), "settings\n")
