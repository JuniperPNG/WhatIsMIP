# =================================================================================================
# c14_incentives.R — paying farmers to plant shade trees: a targeted plan against one price for all
# =================================================================================================
# ROLE     Module C14's example. Forty farms could each plant shade trees. Each has its own yearly
#          cost of doing so (lost coffee, labour) and offers its own habitat value. A programme has
#          a yearly budget. Two ways to spend it:
#            targeted  the programme knows every farm's cost and pays exactly that to the farms a
#                      knapsack model chooses (the best any scheme could do: an upper bound)
#            one price the programme offers one payment per farm; every farm whose cost is at most
#                      the payment joins, and every farm that joins is paid it
#          Stored: the farms, and for a grid of budgets the targeted optimum from HiGHS and the best
#          single price. 90_support/tests/test_widgets.js checks the figure's arithmetic against these.
# USAGE    Rscript 90_support/R/simulations/c14_incentives.R  (from the course folder; a few seconds)
# OUTPUT   90_support/data/sim/c14_incentives.json
# =================================================================================================

source("90_support/R/course_helpers.R")

set.seed(14)
n <- 40
cost    <- round(stats::runif(n, 2, 12))                         # $100 a year, whole numbers
habitat <- round(pmax(1, 6 + 0.35 * cost + stats::rnorm(n, 0, 2.2)), 1)   # dearer farms tend to offer a little more

best_single_price <- function(budget) {
  prices <- sort(unique(cost))
  best <- list(price = 0, habitat = 0, joined = 0, paid = 0)
  for (p in prices) {
    joined <- cost <= p
    paid <- p * sum(joined)
    h <- sum(habitat[joined])
    if (paid <= budget + 1e-9 && h > best$habitat + 1e-12) best <- list(price = p, habitat = h, joined = sum(joined), paid = paid)
  }
  best
}

budgets <- c(40, 60, 80, 100, 120, 160)
cases <- lapply(budgets, function(B) {
  r <- solve_model(habitat, matrix(cost, nrow = 1), lhs = -Inf, rhs = B, maximum = TRUE, types = "I", rel_gap = 0)
  if (r$status != "Optimal") stop("FAIL-FAST: ", r$status, call. = FALSE)
  u <- best_single_price(B)
  list(budget = B, targeted_habitat = r$value, targeted_farms = sum(r$x > 0.5), targeted_paid = sum(cost[r$x > 0.5]),
       price = u$price, price_habitat = u$habitat, price_joined = u$joined, price_paid = u$paid)
})
out <- list(cost = cost, habitat = habitat, cases = cases)
dir.create(file.path("90_support", "data", "sim"), showWarnings = FALSE)
writeLines(jsonlite::toJSON(out, auto_unbox = TRUE, digits = NA), file.path("90_support", "data", "sim", "c14_incentives.json"), useBytes = TRUE)
for (k in cases) cat(sprintf("[c14] budget %3d: targeted %.1f (%d farms) | one price %d: %.1f (%d farms, paid %d)\n",
                             k$budget, k$targeted_habitat, k$targeted_farms, k$price, k$price_habitat, k$price_joined, k$price_paid))
