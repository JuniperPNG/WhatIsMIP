# =================================================================================================
# d9_scaling.R — lab D9's measurements: building the coffee model dense and sparse, solving it
#                large, and solving a coarser version instead
# =================================================================================================
# ROLE     1. Check that the sparse builder gives exactly the dense builder's model (10 x 10).
#          2. Time both builders and measure the matrix's memory at growing sizes.
#          3. Solve the sparse model at 30 x 30 and 50 x 50 with a 1% gap and a time limit.
#          4. Merge 2 x 2 blocks of the 30 x 30 landscape, solve the coarse model, hand the plan
#             back to the fine plots, and score it with the fine landscape's own scorer.
# USAGE    Rscript 90_support/R/benchmarks/d9_scaling.R  (from the course folder; about 10 minutes)
# OUTPUT   90_support/data/timings/d9_scaling.csv and 90_support/data/timings/d9_aggregate.csv
# RULE     Run it alone: timings taken while something else runs are not comparable.
# =================================================================================================

source("90_support/R/course_helpers.R")
source("90_support/R/coffee.R")
source("90_support/R/scaling.R")

# ---- 1. the two builders agree ------------------------------------------------------------------
small <- make_coffee_landscape(seed = 3, n_side = 10)
md <- coffee_model(small, 15); ms <- coffee_model_sparse(small, 15)
same <- isTRUE(all.equal(as.matrix(ms$A), md$A, check.attributes = FALSE)) && isTRUE(all.equal(ms$obj, md$obj)) &&
        identical(ms$lhs, md$lhs) && identical(ms$rhs, md$rhs) && isTRUE(all.equal(ms$upper, md$upper))
if (!same) stop("FAIL-FAST: the sparse builder does not reproduce the dense one.", call. = FALSE)

# ---- 2 and 3. build and solve at growing sizes ---------------------------------------------------
rows <- list()
for (ns in c(10, 20, 30, 50, 80)) {
  land <- make_coffee_landscape(seed = 3, n_side = ns)
  budget <- round(0.15 * ns^2)
  t_dense <- if (ns <= 30) system.time(md <- coffee_model(land, budget))[["elapsed"]] else NA
  mem_dense <- if (ns <= 30) as.numeric(utils::object.size(md$A)) else 8 * (ns^2 * 3 + sum(land$now == "coffee")) * (ns^2 + 2 * sum(land$now == "coffee") + 1)
  t_sparse <- system.time(ms <- coffee_model_sparse(land, budget))[["elapsed"]]
  mem_sparse <- as.numeric(utils::object.size(ms$A))
  solved <- if (ns %in% c(10, 30, 50)) {
    r <- solve_model(ms$obj, ms$A, ms$lhs, ms$rhs, maximum = TRUE, types = ms$types, lower = 0, upper = ms$upper,
                     rel_gap = 0.01, time_limit = if (ns == 50) 120 else 60, threads = 1)
    list(status = r$status, seconds = r$seconds, gap = r$gap)
  } else list(status = NA, seconds = NA, gap = NA)
  rows[[length(rows) + 1]] <- data.frame(n_side = ns, plots = ns^2, variables = ncol(ms$A), rows = nrow(ms$A),
    nonzeros = Matrix::nnzero(ms$A), build_dense_s = t_dense, build_sparse_s = t_sparse,
    memory_dense_mb = mem_dense / 2^20, memory_sparse_mb = mem_sparse / 2^20,
    solve_status = solved$status, solve_s = solved$seconds, solve_gap = solved$gap)
  message("[d9] ", ns, " x ", ns, " done")
}
dir.create(file.path("90_support", "data", "timings"), showWarnings = FALSE, recursive = TRUE)
utils::write.csv(do.call(rbind, rows), file.path("90_support", "data", "timings", "d9_scaling.csv"), row.names = FALSE)

# ---- 4. aggregate 2 x 2, solve, hand back, score -----------------------------------------------
fine <- make_coffee_landscape(seed = 3, n_side = 30)
budget <- round(0.15 * 30^2)
mf <- coffee_model_sparse(fine, budget)
rf <- solve_model(mf$obj, mf$A, mf$lhs, mf$rhs, maximum = TRUE, types = mf$types, lower = 0, upper = mf$upper,
                  rel_gap = 0.001, time_limit = 300, threads = 1)
coarse <- aggregate_land(fine, 2)
coarse_rules <- coffee_rules; coarse_rules$phi <- coffee_rules$phi / 2; coarse_rules$radius <- coffee_rules$radius / 2
mc <- coffee_model_sparse(coarse, budget, rules = coarse_rules)
rc <- solve_model(mc$obj, mc$A, mc$lhs, mc$rhs, maximum = TRUE, types = mc$types, lower = 0, upper = mc$upper,
                  rel_gap = 0, time_limit = 300, threads = 1)
coarse_plan <- coffee_actions[apply(matrix(rc$x[seq_len(mc$n * 3)] > 0.5, ncol = 3, byrow = TRUE), 1, which)]
handed <- disaggregate_plan(fine, coarse, coarse_plan, 2)
fine_plan <- coffee_actions[apply(matrix(rf$x[seq_len(mf$n * 3)] > 0.5, ncol = 3, byrow = TRUE), 1, which)]
scored <- coffee_score(fine, handed)
agg <- data.frame(what = c("fine model", "coarse model, handed back"),
                  units = c(nrow(fine), nrow(coarse)), variables = c(ncol(mf$A), ncol(mc$A)),
                  seconds = c(rf$seconds, rc$seconds), status = c(rf$status, rc$status),
                  income_on_fine_landscape = c(coffee_score(fine, fine_plan)$income, scored$income),
                  spent = c(coffee_score(fine, fine_plan)$cost, scored$cost),
                  fine_bound = c(rf$bound, NA))
utils::write.csv(agg, file.path("90_support", "data", "timings", "d9_aggregate.csv"), row.names = FALSE)
message("[d9] aggregation done")
