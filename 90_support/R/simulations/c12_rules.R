# =================================================================================================
# c12_rules.R — re-planning rules tested many times over, with and without real-world friction
# =================================================================================================
# ROLE     Module C12's closed-loop test. Module C4's restoration programme is run many times, each
#          time in a world drawn from what is believed (the true establishment rates come from the
#          same beta distributions as the starting beliefs). Five rules are run in every world, with
#          the same luck: plan once (fixed), re-plan when the expected shortfall exceeds 10%, 5% or
#          2%, and re-plan every year. Four conditions: monitoring that never or sometimes (20%)
#          misreads an outcome, crossed with crews that reach every planned site or 70% of them.
# USAGE    Rscript 90_support/R/simulations/c12_rules.R  (from the course folder; about half an hour)
# OUTPUT   90_support/data/sim/c12_rules.csv: one row per condition, world and rule
# =================================================================================================

source("90_support/R/course_helpers.R")
source("90_support/R/programme.R")
source("90_support/R/closed_loop.R")

pr    <- make_programme()
sites <- pr$sites
first <- plan_programme(sites, seq_len(pr$horizon), believed_rate(pr$prior), pr$budget, pr$horizon)$year
rules <- data.frame(rule = c("fixed", "trigger", "trigger", "trigger", "yearly"),
                    tolerance = c(NA, 0.10, 0.05, 0.02, 0))
conditions <- expand.grid(misread = c(0, 0.2), carried_out = c(1, 0.7))
worlds <- 60

rows <- list()
t0 <- proc.time()[["elapsed"]]
for (w in seq_len(worlds)) {
  set.seed(1000 + w)
  truth <- c(lowland = stats::rbeta(1, pr$prior$lowland[["success"]], pr$prior$lowland[["failure"]]),
             upland  = stats::rbeta(1, pr$prior$upland[["success"]],  pr$prior$upland[["failure"]]))
  luck      <- stats::runif(nrow(sites))
  luck_read <- stats::runif(nrow(sites))
  luck_do   <- matrix(stats::runif(nrow(sites) * pr$horizon), nrow(sites), pr$horizon)
  for (k in seq_len(nrow(conditions))) for (j in seq_len(nrow(rules))) {
    r <- run_with_friction(sites, truth, strategy = rules$rule[j], budget = pr$budget, horizon = pr$horizon,
                           prior = pr$prior, tolerance = if (is.na(rules$tolerance[j])) 0.02 else rules$tolerance[j],
                           misread = conditions$misread[k], carried_out = conditions$carried_out[k],
                           luck = luck, luck_read = luck_read, luck_do = luck_do, first = first)
    rows[[length(rows) + 1]] <- data.frame(world = w, lowland_truth = truth[["lowland"]], upland_truth = truth[["upland"]],
                                           misread = conditions$misread[k], carried_out = conditions$carried_out[k],
                                           rule = rules$rule[j], tolerance = rules$tolerance[j],
                                           earned = r$earned, replans = r$replans)
  }
  if (w %% 10 == 0) cat(sprintf("[c12] %d of %d worlds, %.0f s\n", w, worlds, proc.time()[["elapsed"]] - t0))
}
out <- do.call(rbind, rows)
dir.create(file.path("90_support", "data", "sim"), showWarnings = FALSE)
utils::write.csv(out, file.path("90_support", "data", "sim", "c12_rules.csv"), row.names = FALSE)
cat("[c12] wrote", nrow(out), "rows in", round(proc.time()[["elapsed"]] - t0), "s\n")
