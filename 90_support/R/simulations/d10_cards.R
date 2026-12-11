# =================================================================================================
# d10_cards.R — lab D10, follow-up 4: the table behind the "decision card" figure
# =================================================================================================
# AIM      Write down, for every situation the farm could be in (year, plots already shaded,
#          plantings that failed), the belief about the establishment rate and what each loop
#          would plant next: the exact policy, the rolling MIP, the rolling scenario MIP and
#          Q-learning. The figure on lab D10's page looks these up; it computes nothing that
#          matters to a decision, so what it shows is exactly what R decided
# CONTEXT  90_support/R/loops.R; the learner's table comes from d10_qlearning.json (seed 1, as in the
#          comparison), so run d10_qlearning.R first
# INPUTS   90_support/R/course_helpers.R, 90_support/R/coffee.R, 90_support/R/loops.R,
#          90_support/data/sim/d10_qlearning.json
# OUTPUTS  90_support/data/sim/d10_cards.json (90_support/tests/test_widgets.js checks the figure
#          against it)
# USAGE    Rscript 90_support/R/simulations/d10_cards.R        (from the course folder; under a minute)
# =================================================================================================

source("90_support/R/course_helpers.R")
source("90_support/R/coffee.R")
source("90_support/R/loops.R")
started <- proc.time()[["elapsed"]]

PROBLEM <- loops_problem()
PRIOR <- PROBLEM$prior

# ---- 1. the four ways of deciding ---------------------------------------------------------------
cat("==== 1. the four ways of deciding\n")

best     <- table_policy(solve_pomdp(PROBLEM)$policy)
rolling  <- rolling_policy(PROBLEM, "shrunk")
scenario <- scenario_policy(PROBLEM)
q <- jsonlite::fromJSON(file.path("90_support", "data", "sim", "d10_qlearning.json"), simplifyVector = FALSE)$learners[[1]]
q_tab <- array(vapply(q$table$values, function(v) if (is.null(v) || identical(v, "NA")) NA_integer_ else as.integer(v), integer(1)),
               dim = unlist(q$table$dim))
learner <- table_policy(q_tab)

# ---- 2. every situation -------------------------------------------------------------------------
cat("==== 2. every situation\n")

plots_for <- function(pol, t, E, f) PROBLEM$acts[[pol(t, E, f)]]$plots
rows <- list()
for (t in seq_len(PROBLEM$T)) for (E in 0:(PROBLEM$M - 1)) for (f in 0:(PROBLEM$crew * PROBLEM$T)) {
  if (!state_possible(PROBLEM, t, E, f)) next
  s <- PROBLEM$size[E + 1]
  rows[[length(rows) + 1]] <- list(t = t, shaded = I(plots_of(E, PROBLEM$n)), f = f, mean = rate_estimate(s, f, PRIOR),
                                   best = I(plots_for(best, t, E, f)), rolling = I(plots_for(rolling, t, E, f)),
                                   scenario = I(plots_for(scenario, t, E, f)), qlearning = I(plots_for(learner, t, E, f)))
}
stopifnot(length(rows) == 416, identical(as.integer(rows[[1]]$best), c(3L, 6L)), identical(as.integer(rows[[1]]$rolling), c(2L, 5L)))
agree <- vapply(c("rolling", "scenario", "qlearning"), function(k) sum(vapply(rows, function(r) identical(as.integer(r[[k]]), as.integer(r$best)), logical(1))), numeric(1))
cat(length(rows), "situations; the same planting as the exact policy in:", paste(names(agree), agree, collapse = ", "), "\n")

# ---- 3. write -----------------------------------------------------------------------------------
cat("==== 3. write 90_support/data/sim/d10_cards.json\n")

farm <- PROBLEM$farm
out <- list(prior = unname(PRIOR), crew = PROBLEM$crew, T = PROBLEM$T, n = PROBLEM$n,
            farm = data.frame(plot = farm$id, col = farm$col, row = farm$row, cost = farm$cost_shade,
                              gain_alone = PROBLEM$gain[1 + bitwShiftL(1L, 0:(PROBLEM$n - 1))]),
            agree = as.list(agree), rows = rows)
writeLines(jsonlite::toJSON(out, auto_unbox = TRUE, digits = NA, dataframe = "rows"), file.path("90_support", "data", "sim", "d10_cards.json"), useBytes = TRUE)
cat("done in", round(proc.time()[["elapsed"]] - started, 1), "s\n")
