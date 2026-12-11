# =================================================================================================
# c10_alternatives.R — plans nearly as good as the best, generated on purpose to be different
# =================================================================================================
# ROLE     Module C10's alternatives for lab D3's landscape (budget $15,000). For each slack (1%, 2%
#          and 5% below the best income), two ways of generating near-optimal plans:
#            avoid    "modelling to generate alternatives" in its classic form: each new plan uses as
#                     few as possible of the actions used by the plans found so far, while earning
#                     at least the best income less the slack
#            random   maximise a random weighting of the actions, under the same income floor
#          Stored: every distinct plan with its income. The figure and
#          90_support/tests/test_widgets.js read it.
# USAGE    Rscript 90_support/R/simulations/c10_alternatives.R
#          (from the course folder; about a minute)
# OUTPUT   90_support/data/sim/c10_alternatives.json
# =================================================================================================

source("90_support/R/course_helpers.R")
source("90_support/R/coffee.R")

land   <- make_coffee_landscape(seed = 3, n_side = 10)
budget <- 15
m      <- coffee_model(land, budget)
best   <- solve_coffee(land, budget)
n_x    <- m$n * 3
act_cols <- sort(c(m$xi(seq_len(m$n), "shade"), m$xi(seq_len(m$n), "forest")))
decode <- function(x) coffee_actions[apply(matrix(x[seq_len(n_x)] > 0.5, ncol = 3, byrow = TRUE), 1, which)]

near_plans <- function(slack, n_avoid = 15, n_random = 15, seed = 10) {
  floor_row <- m$obj; floor_lo <- (1 - slack) * best$value
  A <- rbind(m$A, floor_row); lhs <- c(m$lhs, floor_lo); rhs <- c(m$rhs, Inf)
  plans <- list(best$plan); method <- "best"
  used <- numeric(ncol(m$A))
  mark <- function(plan) { v <- numeric(ncol(m$A)); for (p in which(plan != "keep")) v[m$xi(p, plan[p])] <- 1; v }
  used <- pmax(used, mark(best$plan))
  for (k in seq_len(n_avoid)) {
    r <- solve_model(used, A, lhs, rhs, maximum = FALSE, types = m$types, lower = 0, upper = m$upper, rel_gap = 0)
    if (r$status != "Optimal") break
    plan <- decode(r$x)
    if (any(vapply(plans, identical, logical(1), plan))) break
    plans[[length(plans) + 1]] <- plan; method <- c(method, "avoid")
    used <- pmax(used, mark(plan))
  }
  set.seed(seed)
  for (k in seq_len(n_random)) {
    w <- numeric(ncol(m$A)); w[act_cols] <- stats::runif(length(act_cols), -1, 1)
    r <- solve_model(w, A, lhs, rhs, maximum = TRUE, types = m$types, lower = 0, upper = m$upper, rel_gap = 0)
    if (r$status != "Optimal") next
    plan <- decode(r$x)
    if (any(vapply(plans, identical, logical(1), plan))) next
    plans[[length(plans) + 1]] <- plan; method <- c(method, "random")
  }
  income <- vapply(plans, function(p) coffee_score(land, p)$income, numeric(1))
  list(slack = slack, floor = floor_lo, plans = plans, method = method, income = income)
}

sets <- lapply(c(0.01, 0.02, 0.05), near_plans)
out <- list(budget = budget, best = best$value, n_side = 10,
            now = land$now, sets = sets)
dir.create(file.path("90_support", "data", "sim"), showWarnings = FALSE)
writeLines(jsonlite::toJSON(out, auto_unbox = TRUE, digits = NA), file.path("90_support", "data", "sim", "c10_alternatives.json"), useBytes = TRUE)
for (s in sets) {
  acted <- sapply(s$plans, function(p) p != "keep")
  cat(sprintf("[c10] slack %.0f%%: %d plans (%d avoid, %d random); plots in every plan %d, in some %d; income %.2f to %.2f\n",
              100 * s$slack, length(s$plans), sum(s$method == "avoid"), sum(s$method == "random"),
              sum(rowSums(acted) == ncol(acted)), sum(rowSums(acted) > 0), min(s$income), max(s$income)))
}
