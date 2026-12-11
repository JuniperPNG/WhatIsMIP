# =================================================================================================
# c9_frontier.R — lab D3's landscape with two objectives: income and habitat, every best trade-off
# =================================================================================================
# ROLE     Module C9's frontier. Habitat counts a forest plot as 1 and a shaded plot as 1/2. With a
#          budget of $15,000, the epsilon-constraint method finds, for each habitat floor, the plan
#          with the most income (and, among those, the most habitat). The weighted-sum method finds
#          the plans that maximise a weighted total for weights from 0 to 1. Stored: every frontier
#          plan's income and habitat, and which of them some weight can reach. The figure and
#          90_support/tests/test_widgets.js read this file.
# USAGE    Rscript 90_support/R/simulations/c9_frontier.R  (from the course folder; under a minute)
# OUTPUT   90_support/data/sim/c9_frontier.json
# =================================================================================================

source("90_support/R/course_helpers.R")
source("90_support/R/coffee.R")

land   <- make_coffee_landscape(seed = 3, n_side = 10)
budget <- 400
m      <- coffee_model(land, budget)
habitat_row <- numeric(ncol(m$A))
habitat_row[m$xi(seq_len(m$n), "shade")]  <- 0.5
habitat_row[m$xi(seq_len(m$n), "forest")] <- 1

decode <- function(x) coffee_actions[apply(matrix(x[seq_len(m$n * 3)] > 0.5, ncol = 3, byrow = TRUE), 1, which)]
point_of <- function(plan) c(income = coffee_score(land, plan)$income, habitat = sum((plan == "forest") + 0.5 * (plan == "shade")))

#' Most income with at least `floor` habitat; then, at that income, the most habitat.
eps_solve <- function(floor) {
  r1 <- solve_model(m$obj, rbind(m$A, habitat_row), c(m$lhs, floor), c(m$rhs, Inf), maximum = TRUE,
                    types = m$types, lower = 0, upper = m$upper, rel_gap = 0)
  if (r1$status != "Optimal") return(NULL)
  r2 <- solve_model(habitat_row, rbind(m$A, habitat_row, m$obj), c(m$lhs, floor, r1$value - 1e-7), c(m$rhs, Inf, Inf),
                    maximum = TRUE, types = m$types, lower = 0, upper = m$upper, rel_gap = 0)
  plan <- decode(r2$x)
  c(point_of(plan), floor = floor)
}

frontier <- list(); floor <- 0
repeat {
  p <- eps_solve(floor)
  if (is.null(p)) break
  frontier[[length(frontier) + 1]] <- p
  floor <- p[["habitat"]] + 0.5                      # habitat moves in steps of a half: ask for the next step
}
fr <- unique(as.data.frame(do.call(rbind, frontier))[, c("income", "habitat")])
fr <- fr[order(fr$habitat), ]

# weighted sums, on scaled objectives: weight w on habitat, 1 - w on income
inc_rng <- range(fr$income); hab_rng <- range(fr$habitat)
weighted <- t(sapply(seq(0, 1, by = 0.01), function(w) {
  obj <- (1 - w) * m$obj / diff(inc_rng) + w * habitat_row / diff(hab_rng)
  r <- solve_model(obj, m$A, m$lhs, m$rhs, maximum = TRUE, types = m$types, lower = 0, upper = m$upper, rel_gap = 0)
  point_of(decode(r$x))
}))
reached <- apply(as.matrix(fr), 1, function(pt) any(abs(weighted[, "income"] - pt[["income"]]) < 1e-6 & abs(weighted[, "habitat"] - pt[["habitat"]]) < 1e-9))
fr$weighted <- reached

out <- list(budget = budget, points = fr)
dir.create(file.path("90_support", "data", "sim"), showWarnings = FALSE)
writeLines(jsonlite::toJSON(out, auto_unbox = TRUE, digits = NA, dataframe = "rows"), file.path("90_support", "data", "sim", "c9_frontier.json"), useBytes = TRUE)
cat("[c9]", nrow(fr), "frontier plans;", sum(fr$weighted), "reachable by a weight;", sum(!fr$weighted), "only by a floor\n")
print(fr)
