# =================================================================================================
# c8_spare_share.R — the sparing-or-sharing allocation, solved by HiGHS on a grid of settings
# =================================================================================================
# ROLE     Module C8's figure allocates one landscape among three uses: intensive farming (yield 1,
#          wildlife b_int), wildlife-friendly farming (yield y, wildlife q) and natural land (yield
#          0, wildlife 1), to get the most wildlife while producing at least T. It is a linear
#          programme. This script solves it with HiGHS for a grid of (T, y, q) and stores the answers;
#          90_support/tests/test_widgets.js checks that the figure's own arithmetic gives the same
#          best values.
# USAGE    Rscript 90_support/R/simulations/c8_spare_share.R  (from the course folder; a few seconds)
# OUTPUT   90_support/data/sim/c8_spare_share.json
# =================================================================================================

source("90_support/R/course_helpers.R")

b_int <- 0.1
grid  <- expand.grid(T = c(0.2, 0.4, 0.6, 0.8), y = c(0.3, 0.5, 0.7, 0.9), q = c(0, 0.2, 0.4, 0.6, 0.8, 1))
rows  <- lapply(seq_len(nrow(grid)), function(i) {
  g <- grid[i, ]
  # variables: intensive, shared, natural shares of the land
  r <- solve_model(obj = c(b_int, g$q, 1), A = rbind(c(1, 1, 1), c(1, g$y, 0)), lhs = c(1, g$T), rhs = c(1, Inf),
                   maximum = TRUE, types = "C", lower = 0, upper = 1)
  if (r$status != "Optimal") stop("FAIL-FAST: setting ", i, " did not solve: ", r$status, call. = FALSE)
  list(T = g$T, y = g$y, q = g$q, best = r$value, x = r$x)
})
out <- list(b_int = b_int, cases = rows)
dir.create(file.path("90_support", "data", "sim"), showWarnings = FALSE)
writeLines(jsonlite::toJSON(out, auto_unbox = TRUE, digits = NA), file.path("90_support", "data", "sim", "c8_spare_share.json"), useBytes = TRUE)
cat("[c8] solved", length(rows), "settings\n")
