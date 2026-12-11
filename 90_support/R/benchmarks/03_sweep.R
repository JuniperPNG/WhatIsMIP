# =================================================================================================
# 03_sweep.R — what does a modest sensitivity sweep cost?
# =================================================================================================
# ROLE     Takes ONE landscape and solves the same model for every combination of five budgets
#          and four clumping rewards: 20 full solves. Records the time of each. Feeds module B8.
# USAGE    Rscript 90_support/R/benchmarks/03_sweep.R  (from the course folder; up to ~7 minutes)
# OUTPUT   90_support/data/timings/sweep.csv, 90_support/data/timings/machine.yml
# LIMITS   Every solve stops after `time_limit` seconds; capped runs are recorded with their gap.
#          One solver thread.
# =================================================================================================

source("90_support/R/course_helpers.R")
source("90_support/R/benchmarks/00_machine.R")

time_limit   <- 20
land         <- make_landscape(seed = 2, n_side = 14, n_species = 40)
budget_share <- c(0.06, 0.09, 0.12, 0.15, 0.18)     # budget as a share of the cost of every site
rewards      <- c(0, 0.1, 0.25, 0.4)                # reward for each neighbouring pair chosen

rows <- list()
for (share in budget_share) {
  for (reward in rewards) {
    model <- build_clumped_cover(land, budget = round(share * sum(land$sites$cost)), reward = reward)
    r <- solve_model(model$obj, model$A, model$lhs, model$rhs, maximum = TRUE, types = "I",
                     time_limit = time_limit, threads = 1)
    rows[[length(rows) + 1]] <- data.frame(
      budget_share = share, budget = round(share * sum(land$sites$cost)), reward = reward,
      seconds = round(r$seconds, 3), status = r$status, nodes = r$nodes,
      gap_percent = round(100 * r$gap, 3), value = round(r$value, 3),
      species = sum(r$x[model$n_sites + seq_len(model$n_species)] > 0.5),
      pairs = sum(r$x[model$n_sites + model$n_species + seq_len(model$n_pairs)] > 0.5)
    )
    message(sprintf("budget share %.2f reward %.2f: %6.2f s (%s)", share, reward, r$seconds, r$status))
  }
}
rows <- do.call(rbind, rows)

dir.create(file.path("90_support", "data", "timings"), recursive = TRUE, showWarnings = FALSE)
write.csv(rows, file.path("90_support", "data", "timings", "sweep.csv"), row.names = FALSE)
write_machine_file()
message(sprintf("[benchmark 03] %d solves, %.1f s in total -> 90_support/data/timings/sweep.csv", nrow(rows), sum(rows$seconds)))
