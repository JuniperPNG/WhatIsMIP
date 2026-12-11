# =================================================================================================
# d10_scenario.R — lab D10, follow-up 1: a scenario MIP inside the rolling loop
# =================================================================================================
# AIM      Test the explanation lab D10 gave for the rolling MIP's shortfall: that it comes from the
#          MIP's picture of a planting (a sure fraction of a shaded plot), not from ignoring the
#          value of learning. Replace the yearly MIP by a two-stage scenario MIP (module B13's
#          method) that sees which of this year's plantings could fail, and lets later years replant
#          them, but still plans later years with today's estimate and does not plan to learn
# CONTEXT  90_support/R/loops.R: scenario_mip() lists every pattern of which free plots would
#          establish this year (2^6 = 64 on the farm), each weighted by its exact chance under the
#          belief; scenario_policy() rolls it forward. The exact evaluator is the same as in
#          d10_rolling.R
# WORKFLOW 1. checks: when planting always works, the scenario MIP equals the exact optimum
#          2. the first planting for each known rate: scenario MIP, plain MIP and exact policy
#          3. the rolling scenario loop, exactly: borrowed and stress truths, with and without the
#             trial before planting, and where it differs from the best policy
#          4. the landscape (55 plots): the scenarios can no longer be listed, so they are sampled;
#             model size and solve time for 10 and 20 sampled scenarios
# INPUTS   90_support/R/course_helpers.R, 90_support/R/coffee.R, 90_support/R/loops.R (all invented
#          data)
# OUTPUTS  90_support/data/sim/d10_scenario.json
# USAGE    Rscript 90_support/R/simulations/d10_scenario.R
#          (from the course folder; see the header of section 4 for its time, which depends on the
#          solver)
# READING  Values are gains over sun coffee for twelve years, in $1,000, after planting costs
# =================================================================================================

source("90_support/R/course_helpers.R")
source("90_support/R/coffee.R")
source("90_support/R/loops.R")
started <- proc.time()[["elapsed"]]

PROBLEM <- loops_problem()
PRIOR <- PROBLEM$prior; STRESS <- PROBLEM$settings$stress
N_TRIAL <- PROBLEM$settings$trial_size; C_TRIAL <- PROBLEM$settings$trial_cost
NONE <- rep(FALSE, PROBLEM$n)
show_plots <- function(p) if (length(p)) paste(p, collapse = "+") else "none"

# ---- 1. checks ----------------------------------------------------------------------------------
cat("==== 1. checks\n")

sure <- scenario_mip(PROBLEM$farm, NONE, 1, PROBLEM$T, PROBLEM$crew, PROBLEM$w, p_known = 1)
sure_exact <- solve_mdp(PROBLEM, 1)$value
stopifnot(abs(sure$promise - sure_exact) < 1e-9)
cat("planting always works: scenario MIP", round(sure$promise, 4), "= exact", round(sure_exact, 4), "\n")

# ---- 2. the first planting for each known rate --------------------------------------------------
cat("==== 2. first planting by known rate\n")

by_rate <- do.call(rbind, lapply(c(0.4, 0.5, 0.6, 0.7, 0.8), function(p) {
  sc <- scenario_mip(PROBLEM$farm, NONE, 1, PROBLEM$T, PROBLEM$crew, PROBLEM$w, p_known = p)
  ce <- ce_mip(PROBLEM$farm, NONE, 1, PROBLEM$T, PROBLEM$crew, PROBLEM$w, p)
  ex <- solve_mdp(PROBLEM, p)
  data.frame(rate = p, scenario_year1 = show_plots(sc$plant), scenario_promise = sc$promise,
             mip_year1 = show_plots(ce$schedule[[1]]), exact_year1 = show_plots(PROBLEM$acts[[ex$policy[1, 1, 1]]]$plots),
             exact_value = ex$value)
}))
print(by_rate)
first <- scenario_mip(PROBLEM$farm, NONE, 1, PROBLEM$T, PROBLEM$crew, PROBLEM$w, belief = PRIOR)
cat("borrowed belief: the scenario MIP plants", show_plots(first$plant), "in year 1;", first$variables, "variables,",
    first$constraints, "constraints,", first$scenarios, "scenarios,", round(first$seconds, 2), "s\n")

# ---- 3. the rolling scenario loop, exactly ------------------------------------------------------
cat("==== 3. the rolling scenario loop, exactly\n")

loop <- scenario_policy(PROBLEM)
best <- solve_pomdp(PROBLEM)
v_borrowed <- policy_value(PROBLEM, loop)
v_stress   <- policy_value(PROBLEM, loop, STRESS)
st <- attr(loop, "stats")
differ <- 0
for (t in seq_len(PROBLEM$T)) for (E in 0:(PROBLEM$M - 1)) for (f in 0:(PROBLEM$crew * PROBLEM$T))
  if (state_possible(PROBLEM, t, E, f) && loop(t, E, f) != best$policy[t, E + 1, f + 1]) differ <- differ + 1
cat("expected gain", round(v_borrowed, 4), "(best", round(best$value, 4), "); stress truth", round(v_stress, 4),
    "; differs from the best policy in", differ, "states;", st$solves, "solves,", round(st$seconds, 1), "s of solver time\n")
stopifnot(v_borrowed <= best$value + 1e-9)

# with the trial before planting: the loop for each result, weighted by its chance
trial_value <- function(truth) {
  px <- trial_probs(N_TRIAL, truth)
  -C_TRIAL + sum(vapply(0:N_TRIAL, function(x) {
    pol <- scenario_policy(PROBLEM, c(a = PRIOR[[1]] + x, b = PRIOR[[2]] + N_TRIAL - x))
    px[x + 1] * policy_value(PROBLEM, pol, c(truth[[1]] + x, truth[[2]] + N_TRIAL - x))
  }, numeric(1)))
}
with_trial <- c(borrowed = trial_value(PRIOR), stress = trial_value(STRESS))
cat("with the trial: borrowed", round(with_trial[["borrowed"]], 4), "; stress", round(with_trial[["stress"]], 4), "\n")

# ---- 4. the landscape, with sampled scenarios ---------------------------------------------------
# Listing every pattern is impossible for 55 plots (2^55 of them), so scenarios are drawn. Each
# solve gets 300 seconds; a solve that does not prove its plan best in that time is reported, not
# used as a plan; its remaining gap is what is reported. This section takes about ten minutes
cat("==== 4. the landscape, with sampled scenarios\n")

LAND <- make_coffee_landscape(seed = 3, n_side = 10)
BIG <- LAND[LAND$now == "coffee", ]; rownames(BIG) <- NULL
big_ce <- ce_mip(BIG, rep(FALSE, nrow(BIG)), 1, PROBLEM$T, 10, PROBLEM$w, PRIOR[[1]] / sum(PRIOR), time_limit = 120)
landscape <- do.call(rbind, lapply(c(10, 20), function(S) {
  t0 <- proc.time()[["elapsed"]]
  r <- scenario_mip(BIG, rep(FALSE, nrow(BIG)), 1, PROBLEM$T, 10, PROBLEM$w, belief = PRIOR, sampled = S, seed = 11,
                    time_limit = 300, must_prove = FALSE)
  out <- data.frame(scenarios = S, status = r$status, gap = r$gap, seconds = proc.time()[["elapsed"]] - t0,
                    variables = r$variables, constraints = r$constraints, year1_plots = length(r$plant))
  cat("  ", S, "scenarios:", r$status, "after", round(out$seconds, 1), "s; remaining gap", signif(r$gap, 3), "\n")
  out
}))
print(landscape)

# ---- 5. write -----------------------------------------------------------------------------------
cat("==== 5. write 90_support/data/sim/d10_scenario.json\n")

out <- list(check = list(scenario = sure$promise, exact = sure_exact), by_rate = by_rate,
            first = list(plant = first$plant, variables = first$variables, constraints = first$constraints,
                         scenarios = first$scenarios, seconds = first$seconds, promise = first$promise),
            value = list(borrowed = v_borrowed, stress = v_stress, best = best$value, differ = differ,
                         solves = st$solves, solver_seconds = st$seconds),
            with_trial = as.list(with_trial),
            landscape = list(plots = nrow(BIG), crew = 10, ce_seconds = big_ce$seconds, ce_year1 = length(big_ce$schedule[[1]]),
                             runs = landscape),
            seconds = proc.time()[["elapsed"]] - started)
writeLines(jsonlite::toJSON(out, auto_unbox = TRUE, digits = NA, dataframe = "rows"), file.path("90_support", "data", "sim", "d10_scenario.json"), useBytes = TRUE)
cat("done in", round(out$seconds, 1), "s\n")
