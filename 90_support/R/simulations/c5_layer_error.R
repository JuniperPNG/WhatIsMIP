# =================================================================================================
# c5_layer_error.R — how much error can an input layer carry before the plan suffers? (module C5)
# =================================================================================================
# ROLE     Takes the restoration programme of 90_support/R/programme.R and spoils its benefit layer on
#          purpose, in two ways and at nine sizes, then plans with the spoiled layer and scores
#          the plan with the true one.
#            "each site on its own"     every site gets its own error
#            "shared within a region"   all lowland sites share one error, all upland sites another
#          For each plan it records what was lost, how many sites moved, and how far the plan's
#          own claim ran ahead of what it delivered.
# USAGE    Rscript 90_support/R/simulations/c5_layer_error.R  (from the course folder; about 2 minutes)
# OUTPUT   90_support/data/sim/c5_layer_error.csv   one row per error kind, error size and repeat
# NOTE     Errors are relative: an error of 0.2 means the layer is typically 20 per cent off.
# =================================================================================================

source("90_support/R/course_helpers.R")
source("90_support/R/programme.R")

sizes   <- seq(0, 0.40, by = 0.05)
repeats <- 30

prog  <- make_programme()
sites <- prog$sites
years <- seq_len(prog$horizon)
rate  <- believed_rate(prog$prior)
best  <- plan_programme(sites, years, rate, prog$budget, prog$horizon)

set.seed(2027)
t0   <- proc.time()[["elapsed"]]
rows <- list()
for (kind in c("each site on its own", "shared within a region")) {
  for (size in sizes) {
    for (k in seq_len(repeats)) {
      error <- if (kind == "each site on its own") {
        stats::rnorm(nrow(sites), 0, size)
      } else {
        stats::rnorm(2, 0, size)[match(sites$region, c("lowland", "upland"))]
      }
      spoiled <- sites
      spoiled$benefit <- sites$benefit * pmax(1 + error, 0.05)       # a layer cannot go negative
      plan      <- plan_programme(spoiled, years, rate, prog$budget, prog$horizon)
      delivered <- plan_value(sites, plan$year, rate, prog$horizon)   # scored with the true layer
      rows[[length(rows) + 1]] <- data.frame(
        kind = kind, error_size = size, repeat_id = k,
        lost_percent      = round(100 * (1 - delivered / best$value), 3),
        overclaim_percent = round(100 * (plan$value / delivered - 1), 3),
        sites_moved       = sum(!mapply(identical, plan$year, best$year))
      )
    }
  }
  message(sprintf("[c5] %s done, %.0f s", kind, proc.time()[["elapsed"]] - t0))
}
rows <- do.call(rbind, rows)

dir.create(file.path("90_support", "data", "sim"), recursive = TRUE, showWarnings = FALSE)
write.csv(rows, file.path("90_support", "data", "sim", "c5_layer_error.csv"), row.names = FALSE)
message(sprintf("[c5] %d plans, %.0f s -> 90_support/data/sim/c5_layer_error.csv", nrow(rows), proc.time()[["elapsed"]] - t0))
