# =================================================================================================
# d10_rolling.R — lab D10, loop 1: a rolling horizon, with the rate updated from the farm's record
# =================================================================================================
# AIM      Show the first of the three loops on lab D10's six-plot farm, and say what it costs and
#          what it leaves out. Each year the loop estimates the establishment rate from the farm's
#          own record, pulled towards the borrowed figure (a beta-binomial belief), solves a MIP for
#          the years left as if that rate were certain, and plants this year's part of the plan
# CONTEXT  90_support/R/loops.R holds the farm, the MIP (ce_mip) and the exact evaluator. Exact
#          means: every possible run of establishments is weighed by its probability, so nothing
#          here is left to chance except the worked example and the landscape run, which play out
#          sampled futures
# WORKFLOW 1. the farm and two checks (year weights against lab D3's scorer; MIP against the exact
#             optimum when planting always works)
#          2. one future, year by year: estimate, plan, promise, what happened
#          3. exact values: shrunk and raw estimates, and the same loop with the exact farm model
#          4. promises after year 1 against what the loop then delivers
#          5. a trial before planting: what it is worth to this loop, by re-solving the MIP and
#             exactly
#          6. the same loop on the whole landscape of lab D3 (55 coffee plots), where nothing exact
#             can be computed
# INPUTS   90_support/R/course_helpers.R, 90_support/R/coffee.R, 90_support/R/loops.R (all invented
#          data)
# OUTPUTS  90_support/data/sim/d10_rolling.json
# USAGE    Rscript 90_support/R/simulations/d10_rolling.R
#          (from the course folder; about a minute and a half)
# READING  Values are gains over staying in sun coffee for twelve years, in $1,000, after planting
#          costs. "Promise" is what the MIP's own plan says it will earn; "exact" is what the loop
#          is expected to earn when its plans meet plantings that establish or fail
# =================================================================================================

source("90_support/R/course_helpers.R")
source("90_support/R/coffee.R")
source("90_support/R/loops.R")
started <- proc.time()[["elapsed"]]

# ---- 1. the farm and two checks -----------------------------------------------------------------
cat("==== 1. the farm and two checks\n")

PROBLEM <- loops_problem()
FARM <- PROBLEM$farm
PRIOR <- PROBLEM$prior
cat("farm:", PROBLEM$n, "coffee plots; year weights", PROBLEM$w, "; actions a year", length(PROBLEM$acts), "\n")

# the year weights must count every income year exactly once: compare with lab D3's scorer, year by
# year, on 50 random growing sets of shaded plots
set.seed(101)
weight_gaps <- vapply(1:50, function(k) {
  sets <- integer(PROBLEM$T); E <- 0L
  for (t in seq_len(PROBLEM$T)) { E <- bitwOr(E, set_of(sample(PROBLEM$n, sample(0:2, 1)))); sets[t] <- E }
  sum(PROBLEM$w * PROBLEM$gain[sets + 1]) - gain_year_by_year(FARM, sets, PROBLEM$horizon, PROBLEM$lag)
}, numeric(1))
stopifnot(max(abs(weight_gaps)) < 1e-9)
cat("year weights agree with the year-by-year scorer on 50 random schedules (largest gap",
    signif(max(abs(weight_gaps)), 2), ")\n")

# when every planting establishes, the MIP's plan is the exact optimum: same value, to 1e-9
sure_mdp <- solve_mdp(PROBLEM, 1)
sure_mip <- ce_mip(FARM, rep(FALSE, PROBLEM$n), 1, PROBLEM$T, PROBLEM$crew, PROBLEM$w, 1)
stopifnot(abs(sure_mdp$value - sure_mip$promise) < 1e-9)
cat("planting always works: exact optimum", round(sure_mdp$value, 4), "= MIP", round(sure_mip$promise, 4), "\n")

singles <- PROBLEM$gain[1 + bitwShiftL(1L, 0:(PROBLEM$n - 1))]
farm_table <- data.frame(plot = FARM$id, col = FARM$col, row = FARM$row, value = FARM$value,
                         damage = FARM$damage, cost = FARM$cost_shade, single_gain = singles)
print(farm_table)

# ---- 2. one future, year by year ----------------------------------------------------------------
cat("==== 2. one future, year by year\n")

FUTURES <- make_futures(PROBLEM, 200, PRIOR, seed = 2026)
pick <- which(FUTURES$p > 0.55 & FUTURES$p < 0.65)[1]           # a future near the borrowed figure
p_true <- FUTURES$p[pick]; U <- FUTURES$U[pick, , ]
cat("future", pick, "of 200: true rate", round(p_true, 3), "\n")

trace_rolling <- function(estimate) {
  E <- 0L; f <- 0L; tries <- integer(PROBLEM$n); rows <- list()
  for (t in seq_len(PROBLEM$T)) {
    s <- PROBLEM$size[E + 1]
    phat <- rate_estimate(s, f, PRIOR, estimate)
    plan <- ce_mip(FARM, seq_len(PROBLEM$n) %in% plots_of(E, PROBLEM$n), t, PROBLEM$T, PROBLEM$crew, PROBLEM$w, phat)
    now <- plan$schedule[[1]]
    ok <- vapply(now, function(q) { tries[q] <<- tries[q] + 1L; U[q, tries[q]] < p_true }, logical(1))
    rows[[t]] <- data.frame(year = t, record = sprintf("%d of %d", s, s + f), estimate = phat,
                            plan = paste(vapply(plan$schedule, function(x) if (length(x)) paste(x, collapse = "+") else "-", ""), collapse = " | "),
                            promise = plan$promise, planted = if (length(now)) paste(now, collapse = "+") else "-",
                            established = if (any(ok)) paste(now[ok], collapse = "+") else "-")
    E <- bitwOr(E, set_of(now[ok])); f <- f + sum(!ok)
  }
  out <- do.call(rbind, rows)
  attr(out, "gain") <- play_future(PROBLEM, rolling_policy(PROBLEM, estimate), p_true, U)$gain
  out
}
example <- trace_rolling("shrunk")
print(example)
cat("gain in this future:", round(attr(example, "gain"), 3), "\n")

# ---- 3. exact values ----------------------------------------------------------------------------
cat("==== 3. exact values\n")

roll_shrunk <- rolling_policy(PROBLEM, "shrunk")
roll_raw    <- rolling_policy(PROBLEM, "raw")
exact_model <- ce_exact_policy(PROBLEM, "shrunk")
pomdp       <- solve_pomdp(PROBLEM)
values <- c(rolling_shrunk = policy_value(PROBLEM, roll_shrunk),
            rolling_raw    = policy_value(PROBLEM, roll_raw),
            exact_model    = policy_value(PROBLEM, exact_model),
            best           = pomdp$value)
print(round(values, 4))
stats_shrunk <- attr(roll_shrunk, "stats")
cat("MIP solves for every possible state:", stats_shrunk$solves, "in", round(stats_shrunk$seconds, 2), "s of solver time\n")

possible <- expand.grid(t = seq_len(PROBLEM$T), E = 0:(PROBLEM$M - 1), f = 0:(PROBLEM$crew * PROBLEM$T))
possible <- possible[mapply(function(t, E, f) state_possible(PROBLEM, t, E, f), possible$t, possible$E, possible$f), ]
differ_model <- sum(mapply(function(t, E, f) roll_shrunk(t, E, f) != exact_model(t, E, f), possible$t, possible$E, possible$f))
differ_raw   <- sum(mapply(function(t, E, f) roll_shrunk(t, E, f) != roll_raw(t, E, f), possible$t, possible$E, possible$f))
first_mip   <- PROBLEM$acts[[roll_shrunk(1, 0L, 0)]]$plots
first_exact <- PROBLEM$acts[[exact_model(1, 0L, 0)]]$plots
cat("states:", nrow(possible), "; MIP loop and exact-model loop choose differently in", differ_model,
    "; shrunk and raw in", differ_raw, "\n")
cat("first year: MIP plants", first_mip, "; exact model plants", first_exact, "\n")
stopifnot(values[["exact_model"]] <= values[["best"]] + 1e-9, values[["rolling_shrunk"]] <= values[["best"]] + 1e-9,
          values[["rolling_raw"]] <= values[["best"]] + 1e-9)

# the plan a MIP makes at the borrowed figure, against the best first move with that rate known
by_rate <- do.call(rbind, lapply(c(0.4, 0.5, 0.6, 0.7, 0.8), function(ph) {
  m <- ce_mip(FARM, rep(FALSE, PROBLEM$n), 1, PROBLEM$T, PROBLEM$crew, PROBLEM$w, ph)
  d <- solve_mdp(PROBLEM, ph)
  data.frame(rate = ph, mip_year1 = paste(m$schedule[[1]], collapse = "+"), mip_promise = m$promise,
             exact_year1 = paste(PROBLEM$acts[[d$policy[1, 1, 1]]]$plots, collapse = "+"), exact_value = d$value)
}))
print(by_rate)

# ---- 4. promises after year 1 -------------------------------------------------------------------
cat("==== 4. promises after year 1\n")

# after year 1's plantings, the plan for years 2 to 4 promises a value; the exact value is what the
# loop then delivers, on average, given the farm's record so far
year1 <- first_mip
after_year1 <- do.call(rbind, lapply(0:length(year1), function(j) {
  E <- set_of(year1[seq_len(j)]); f <- length(year1) - j
  do.call(rbind, lapply(c("shrunk", "raw"), function(est) {
    phat <- rate_estimate(j, f, PRIOR, est)
    promise <- ce_mip(FARM, seq_len(PROBLEM$n) %in% plots_of(E, PROBLEM$n), 2, PROBLEM$T, PROBLEM$crew, PROBLEM$w, phat)$promise
    pol <- if (est == "shrunk") roll_shrunk else roll_raw
    sol <- backward_induction(PROBLEM, believed_rate(PRIOR[[1]], PRIOR[[2]]), choose = pol)
    data.frame(record = sprintf("%d of %d", j, length(year1)), estimate_kind = est, estimate = phat,
               promise = promise, delivered = sol$V[2, E + 1, f + 1])
  }))
}))
print(after_year1)

# ---- 5. a trial before planting -----------------------------------------------------------------
cat("==== 5. a trial before planting\n")

n_trial <- PROBLEM$settings$trial_size; c_trial <- PROBLEM$settings$trial_cost
promise_given <- function(prior) ce_mip(FARM, rep(FALSE, PROBLEM$n), 1, PROBLEM$T, PROBLEM$crew, PROBLEM$w, prior[[1]] / sum(prior))$promise
exact_given   <- function(prior) policy_value(PROBLEM, rolling_policy(PROBLEM, "shrunk", prior), truth = prior)
trial_promise <- trial_evsi(n_trial, PRIOR, promise_given)
trial_exact   <- trial_evsi(n_trial, PRIOR, exact_given)
cat("trial of", n_trial, "test patches at", c_trial, ": worth", round(trial_promise$evsi, 4), "by the MIP's promises,",
    round(trial_exact$evsi, 4), "exactly, to this loop\n")
stopifnot(abs(sum(trial_exact$px) - 1) < 1e-12)
with_trial <- if (trial_promise$evsi > c_trial) -c_trial + sum(trial_exact$px * trial_exact$values) else trial_exact$values[1]
cat("the loop with a trial bought when its value beats its cost:", round(with_trial, 4), "\n")

# ---- 6. the same loop on the whole landscape ----------------------------------------------------
cat("==== 6. the whole landscape (55 coffee plots)\n")

LAND <- make_coffee_landscape(seed = 3, n_side = 10)
BIG <- LAND[LAND$now == "coffee", ]; rownames(BIG) <- NULL
BIG_CREW <- 10
big_w <- PROBLEM$w
big_base <- coffee_score(BIG, rep("keep", nrow(BIG)))$income
big_gain <- function(shaded) { plan <- rep("keep", nrow(BIG)); plan[shaded] <- "shade"; coffee_score(BIG, plan)$income - big_base }
BIG_RUNS <- 20
set.seed(2028)
big_p <- stats::rbeta(BIG_RUNS, PRIOR[[1]], PRIOR[[2]])
big_U <- array(stats::runif(BIG_RUNS * nrow(BIG) * PROBLEM$T), c(BIG_RUNS, nrow(BIG), PROBLEM$T))
solve_seconds <- c(); big_gains <- numeric(BIG_RUNS); size <- NULL
for (i in seq_len(BIG_RUNS)) {
  shaded <- rep(FALSE, nrow(BIG)); f <- 0L; tries <- integer(nrow(BIG)); g <- 0
  for (t in seq_len(PROBLEM$T)) {
    phat <- rate_estimate(sum(shaded), f, PRIOR, "shrunk")
    plan <- ce_mip(BIG, shaded, t, PROBLEM$T, BIG_CREW, big_w, phat, time_limit = 120)
    if (is.null(size)) size <- c(variables = plan$variables, constraints = plan$constraints)
    solve_seconds <- c(solve_seconds, plan$seconds)
    now <- plan$schedule[[1]]
    ok <- vapply(now, function(q) { tries[q] <<- tries[q] + 1L; big_U[i, q, tries[q]] < big_p[i] }, logical(1))
    shaded[now[ok]] <- TRUE; f <- f + sum(!ok)
    g <- g - sum(BIG$cost_shade[now]) + big_w[t] * big_gain(which(shaded))
  }
  big_gains[i] <- g
  cat("  landscape future", i, "of", BIG_RUNS, ": rate", round(big_p[i], 2), ", shaded", sum(shaded), ", gain", round(g, 2), "\n")
}
cat("landscape MIP: ", size[["variables"]], "variables,", size[["constraints"]], "constraints; solve seconds median",
    round(stats::median(solve_seconds), 3), ", longest", round(max(solve_seconds), 3), "\n")
states_big <- count_states(nrow(BIG), BIG_CREW, PROBLEM$T)
cat("an exact policy for the landscape would need about", format(states_big, scientific = TRUE, digits = 3), "states\n")

# ---- 7. write -----------------------------------------------------------------------------------
cat("==== 7. write 90_support/data/sim/d10_rolling.json\n")

out <- list(
  settings = PROBLEM$settings[c("action_years", "crew", "horizon", "lag", "trial_size", "trial_cost")],
  prior = as.list(PRIOR), weights = PROBLEM$w, farm = farm_table,
  checks = list(weight_gap = max(abs(weight_gaps)), sure_exact = sure_mdp$value, sure_mip = sure_mip$promise,
                sure_schedule = lapply(sure_mip$schedule, as.integer)),
  example = list(future = pick, rate = p_true, gain = attr(example, "gain"), years = example),
  values = as.list(values), states = nrow(possible), differ_model = differ_model, differ_raw = differ_raw,
  first_mip = first_mip, first_exact = first_exact, by_rate = by_rate, mip_solves = stats_shrunk$solves,
  mip_seconds = stats_shrunk$seconds, after_year1 = after_year1,
  trial = list(size = n_trial, cost = c_trial, evsi_promise = trial_promise$evsi, evsi_exact = trial_exact$evsi,
               px = trial_exact$px, value_with_trial = with_trial),
  landscape = list(plots = nrow(BIG), crew = BIG_CREW, runs = BIG_RUNS, variables = size[["variables"]],
                   constraints = size[["constraints"]], solve_median = stats::median(solve_seconds),
                   solve_max = max(solve_seconds), solves = length(solve_seconds), mean_gain = mean(big_gains),
                   states = states_big),
  seconds = proc.time()[["elapsed"]] - started)
writeLines(jsonlite::toJSON(out, auto_unbox = TRUE, digits = NA, dataframe = "rows"), file.path("90_support", "data", "sim", "d10_rolling.json"), useBytes = TRUE)
cat("done in", round(out$seconds, 1), "s\n")
