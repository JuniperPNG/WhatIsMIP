# =================================================================================================
# 02_tree_search.R — how does solving time grow with size, and how much does it vary?
# =================================================================================================
# ROLE     Solves one family of spatial selection models ("clumped coverage", see
#          build_clumped_cover() in 90_support/R/course_helpers.R) at five sizes, four random
#          landscapes per size. For each it records the time for the whole-number model and, for
#          comparison, the time for its LP relaxation. Feeds module B8.
# USAGE    Rscript 90_support/R/benchmarks/02_tree_search.R  (from the course folder; up to ~8 minutes)
# OUTPUT   90_support/data/timings/tree_search.csv, 90_support/data/timings/machine.yml
# LIMITS   Every solve stops after `time_limit` seconds. A run that hits the limit is recorded
#          with status "Time limit reached" and the gap it had reached. One solver thread, so the
#          timings are repeatable.
# =================================================================================================

source("90_support/R/course_helpers.R")
source("90_support/R/benchmarks/00_machine.R")

time_limit <- 20
sizes      <- c(8, 12, 16, 20, 24)
seeds      <- 1:4
n_species  <- 40

rows <- list()
for (ns in sizes) {
  for (seed in seeds) {
    land  <- make_landscape(seed = seed, n_side = ns, n_species = n_species)
    model <- build_clumped_cover(land, budget = round(0.12 * sum(land$sites$cost)), reward = 0.25)
    whole <- solve_model(model$obj, model$A, model$lhs, model$rhs, maximum = TRUE, types = "I",
                         time_limit = time_limit, threads = 1)
    relax <- solve_model(model$obj, model$A, model$lhs, model$rhs, maximum = TRUE, types = "C",
                         time_limit = time_limit, threads = 1)
    rows[[length(rows) + 1]] <- data.frame(
      n_side = ns, sites = ns^2, seed = seed, variables = length(model$obj), constraints = nrow(model$A),
      seconds_whole = round(whole$seconds, 3), status = whole$status, nodes = whole$nodes,
      gap_percent = round(100 * whole$gap, 3), value_whole = round(whole$value, 3),
      seconds_relaxed = round(relax$seconds, 3), value_relaxed = round(relax$value, 3)
    )
    message(sprintf("side %2d seed %d: whole %6.2f s (%s, %s nodes, gap %.2f%%)   relaxed %5.2f s",
                    ns, seed, whole$seconds, whole$status, format(whole$nodes), 100 * whole$gap, relax$seconds))
  }
}
rows <- do.call(rbind, rows)

dir.create(file.path("90_support", "data", "timings"), recursive = TRUE, showWarnings = FALSE)
write.csv(rows, file.path("90_support", "data", "timings", "tree_search.csv"), row.names = FALSE)
write_machine_file()
message("[benchmark 02] wrote 90_support/data/timings/tree_search.csv")
