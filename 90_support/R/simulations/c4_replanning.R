# =================================================================================================
# c4_replanning.R — is it worth revising a plan as results come in? (feeds module C4)
# =================================================================================================
# ROLE     Runs the restoration programme of 90_support/R/programme.R in many possible worlds. In each
#          world the real establishment rates are drawn from the starting beliefs, and the
#          programme is carried out under several strategies that all meet the same luck:
#            fixed        plan once, never look again
#            yearly       re-plan every year
#            trigger      re-plan only when the plan in hand is expected to fall more than a
#                         tolerance short of the best plan (four tolerances)
#            clairvoyant  a planner who knew the real rates from the start (a yardstick)
# USAGE    Rscript 90_support/R/simulations/c4_replanning.R  (from the course folder; about 8 minutes)
# OUTPUT   90_support/data/sim/c4_replanning.csv   one row per world and strategy
# NOTE     Kept out of the page because it solves roughly 16,000 small models. The page reads
#          the stored results. Change `n_worlds` or `tolerances` here and run it again.
# =================================================================================================

source("90_support/R/course_helpers.R")
source("90_support/R/programme.R")

n_worlds   <- 200
tolerances <- c(0.01, 0.02, 0.05, 0.10)

prog    <- make_programme()
sites   <- prog$sites
horizon <- prog$horizon
budget  <- prog$budget
prior   <- prog$prior
first   <- plan_programme(sites, seq_len(horizon), believed_rate(prior), budget, horizon)$year

# ---- the worlds: real rates drawn from the starting beliefs, and one "luck" number per site -----
set.seed(2026)
truths <- data.frame(
  lowland = stats::rbeta(n_worlds, prior$lowland[["success"]], prior$lowland[["failure"]]),
  upland  = stats::rbeta(n_worlds, prior$upland[["success"]],  prior$upland[["failure"]])
)
luck <- matrix(stats::runif(n_worlds * nrow(sites)), n_worlds)

t0   <- proc.time()[["elapsed"]]
rows <- vector("list", n_worlds)
for (w in seq_len(n_worlds)) {
  truth <- c(lowland = truths$lowland[w], upland = truths$upland[w])
  run <- function(strategy, tolerance = 0) {
    r <- run_programme(sites, truth, strategy, budget, horizon, prior, tolerance = tolerance,
                       luck = luck[w, ], first = first)
    c(earned = r$earned, replans = r$replans, moved = r$moved, lowland_sites = r$lowland_tried)
  }
  # the clairvoyant knows the rates, not which individual sites will fail
  clair       <- plan_programme(sites, seq_len(horizon), truth, budget, horizon)$year
  establishes <- luck[w, ] < truth[sites$region]
  out <- rbind(
    run("fixed"), run("yearly"),
    do.call(rbind, lapply(tolerances, function(tol) run("trigger", tol))),
    c(earned = sum(sites$benefit * establishes * (horizon - clair + 1), na.rm = TRUE), replans = 0,
      moved = 0, lowland_sites = sum(!is.na(clair) & sites$region == "lowland"))
  )
  rows[[w]] <- data.frame(
    world = w, lowland_truth = round(truth[["lowland"]], 4), upland_truth = round(truth[["upland"]], 4),
    strategy  = c("fixed", "yearly", rep("trigger", length(tolerances)), "clairvoyant"),
    tolerance = c(NA, 0, tolerances, NA),
    out, row.names = NULL
  )
  if (w %% 20 == 0) message(sprintf("[c4] %d of %d worlds, %.0f s", w, n_worlds, proc.time()[["elapsed"]] - t0))
}
rows <- do.call(rbind, rows)

dir.create(file.path("90_support", "data", "sim"), recursive = TRUE, showWarnings = FALSE)
write.csv(rows, file.path("90_support", "data", "sim", "c4_replanning.csv"), row.names = FALSE)
message(sprintf("[c4] %d worlds, %.0f s -> 90_support/data/sim/c4_replanning.csv", n_worlds, proc.time()[["elapsed"]] - t0))
