# =================================================================================================
# e7_forms.R — module E7's measurement: two ways to write the same heat-network design model
# =================================================================================================
# ROLE     Solve module E7's toy town with the textbook form (one shared flow of heat, held to
#          built pipes by a large constant) and with the traced-supply form of
#          90_support/R/network.R, each on one thread, three times, with a time limit of 60 seconds.
# USAGE    Rscript 90_support/R/benchmarks/e7_forms.R        (from the course folder; about 4 minutes)
# OUTPUT   90_support/data/timings/e7_forms.csv
# RULE     Run it alone: timings taken while something else runs are not comparable. This PC is
#          shared with other work, so the page reports the pattern, not the exact seconds.
# =================================================================================================

source("90_support/R/course_helpers.R")
source("90_support/R/network.R")
town <- make_town(seed = 7, n_side = 6, plant_capacity = 45)
forms <- list(textbook = network_model_single(town), traced = network_model(town))
rows <- list()
for (rep in 1:3) for (nm in names(forms)) {
  m <- forms[[nm]]
  r <- solve_model(m$obj, m$A, m$lhs, m$rhs, maximum = TRUE, types = m$types, lower = 0, upper = m$upper,
                   rel_gap = 0, time_limit = 60, threads = 1)
  rows[[length(rows) + 1]] <- data.frame(form = nm, rep = rep, variables = ncol(m$A), rows = nrow(m$A),
    integers = sum(m$types == "I"), status = r$status, seconds = r$seconds, value = r$value,
    bound = r$bound, gap = r$gap, nodes = r$nodes,
    highs = as.character(utils::packageVersion("highs")), date = format(Sys.Date()))
  message("[e7] ", nm, " run ", rep, ": ", r$status, " in ", round(r$seconds, 1), " s")
}
dir.create(file.path("90_support", "data", "timings"), showWarnings = FALSE, recursive = TRUE)
utils::write.csv(do.call(rbind, rows), file.path("90_support", "data", "timings", "e7_forms.csv"), row.names = FALSE)
message("[e7] written 90_support/data/timings/e7_forms.csv")
