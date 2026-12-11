# =================================================================================================
# d10_compare.R — lab D10: the three loops and three baselines on the same simulated futures
# =================================================================================================
# AIM      Put every way of deciding on the same footing: the same farm, the same 2,000 futures
#          (a true establishment rate and the luck of every planting), and the same yardsticks:
#          expected gain, regret against a planner who knows the rate, the chance of ending below
#          sun coffee, the mean of the worst tenth of futures, and compute time. Then repeat on
#          2,000 futures from a stress truth, where the borrowed figure was too optimistic
# CONTEXT  90_support/R/loops.R holds every policy. The learner's table comes from d10_qlearning.R,
#          so run that first. Since 29 November it also plays the rolling scenario MIP
#          (90_support/R/loops.R, 4b), with and without the trial. Each mean from the futures is
#          checked against the policy's exact expected value (every run of establishments weighed by
#          its probability)
# WORKFLOW 1. the policies
#          2. common futures: the borrowed belief as the truth, and the stress truth
#          3. play every policy on every future; summarise; check against the exact values
#          4. compute time
#          5. one future, every loop: what each recommends, year by year
# INPUTS   90_support/R/course_helpers.R, 90_support/R/coffee.R, 90_support/R/loops.R;
#          90_support/data/sim/d10_qlearning.json
# OUTPUTS  90_support/data/sim/d10_compare.json
# USAGE    Rscript 90_support/R/simulations/d10_compare.R
#          (from the course folder; about eight minutes)
# READING  Gains are over sun coffee for twelve years, in $1,000, after planting costs. Regret is
#          against a planner who knows the farm's rate from the start but not the luck of each
#          planting: the most that learning faster could give. Two risk measures: the chance of
#          ending below sun coffee, and of losing more than $1,000 (a trial's fee alone is $100)
# =================================================================================================

source("90_support/R/course_helpers.R")
source("90_support/R/coffee.R")
source("90_support/R/loops.R")
started <- proc.time()[["elapsed"]]

PROBLEM <- loops_problem()
PRIOR <- PROBLEM$prior; STRESS <- PROBLEM$settings$stress
N_TRIAL <- PROBLEM$settings$trial_size; C_TRIAL <- PROBLEM$settings$trial_cost
N_FUTURES <- 2000

# ---- 1. the policies ----------------------------------------------------------------------------
cat("==== 1. the policies\n")

t0 <- proc.time()[["elapsed"]]; POMDP <- solve_pomdp(PROBLEM); pomdp_seconds <- proc.time()[["elapsed"]] - t0
q <- jsonlite::fromJSON(file.path("90_support", "data", "sim", "d10_qlearning.json"), simplifyVector = FALSE)
learner <- q$learners[[1]]                                   # every learner ended with the same value
# situations that cannot arise are stored as "NA" (jsonlite writes a missing number as text)
q_tab <- array(vapply(learner$table$values, function(v) if (is.null(v) || identical(v, "NA")) NA_integer_ else as.integer(v), integer(1)),
               dim = unlist(learner$table$dim))

trial_prior <- function(x) c(a = PRIOR[[1]] + x, b = PRIOR[[2]] + N_TRIAL - x)
roll_by_x  <- lapply(0:N_TRIAL, function(x) rolling_policy(PROBLEM, "shrunk", trial_prior(x)))
pomdp_by_x <- lapply(0:N_TRIAL, function(x) table_policy(solve_pomdp(PROBLEM, trial_prior(x))$policy))
scen_by_x  <- lapply(0:N_TRIAL, function(x) scenario_policy(PROBLEM, trial_prior(x)))   # added 29 November

# is the trial worth buying? the rolling loop asks its own MIP (re-solving for every trial result);
# the exact policy asks its own exact values. Both say yes here: see d10_rolling.R and d10_pomdp.R
promise_of <- function(prior) ce_mip(PROBLEM$farm, rep(FALSE, PROBLEM$n), 1, PROBLEM$T, PROBLEM$crew, PROBLEM$w, prior[[1]] / sum(prior))$promise
buy_roll  <- trial_evsi(N_TRIAL, PRIOR, promise_of)$evsi > C_TRIAL
buy_pomdp <- trial_evsi(N_TRIAL, PRIOR, function(prior) solve_pomdp(PROBLEM, prior)$value)$evsi > C_TRIAL
buy_scen  <- trial_evsi(N_TRIAL, PRIOR, function(prior) scenario_mip(PROBLEM$farm, rep(FALSE, PROBLEM$n), 1, PROBLEM$T, PROBLEM$crew,
                                                                      PROBLEM$w, belief = prior)$promise)$evsi > C_TRIAL
stopifnot(buy_roll, buy_pomdp, buy_scen)

POLICIES <- list(
  nothing        = list(label = "Do nothing", policy = nothing_policy(PROBLEM)),
  plan_once      = list(label = "Plan once (current practice)", policy = plan_once_policy(PROBLEM)),
  rule           = list(label = "Rule of thumb", policy = rule_policy(PROBLEM)),
  rolling_raw    = list(label = "Rolling MIP, raw rate", policy = rolling_policy(PROBLEM, "raw")),
  rolling        = list(label = "Rolling MIP, shrunk rate", policy = rolling_policy(PROBLEM, "shrunk")),
  rolling_trial  = list(label = "Rolling MIP, with the trial", trial = roll_by_x),
  rolling_scenario = list(label = "Rolling scenario MIP", policy = scenario_policy(PROBLEM)),
  rolling_scenario_trial = list(label = "Rolling scenario MIP, with the trial", trial = scen_by_x),
  pomdp          = list(label = "Exact (POMDP)", policy = table_policy(POMDP$policy)),
  pomdp_trial    = list(label = "Exact (POMDP), with the trial", trial = pomdp_by_x),
  qlearning      = list(label = "Q-learning", policy = table_policy(q_tab))
)
cat(length(POLICIES), "policies; the learner's table is seed", learner$seed, "\n")

# ---- 2. common futures --------------------------------------------------------------------------
cat("==== 2. common futures\n")

TRUTHS <- list(borrowed = list(label = "Borrowed belief is right", truth = PRIOR, seed = 2026),
               stress   = list(label = "Borrowed figure too optimistic", truth = STRESS, seed = 2027))
futures <- lapply(TRUTHS, function(tr) make_futures(PROBLEM, N_FUTURES, tr$truth, tr$seed))
for (nm in names(futures)) cat(nm, ": mean true rate", round(mean(futures[[nm]]$p), 3), "\n")

# ---- 3. play, summarise, check ------------------------------------------------------------------
cat("==== 3. play every policy on every future\n")

play_one <- function(spec, fut, i) {
  if (is.null(spec$trial)) return(play_future(PROBLEM, spec$policy, fut$p[i], fut$U[i, , ])$gain)
  x <- sum(fut$trial[i, ] < fut$p[i])                       # test patches that established
  -C_TRIAL + play_future(PROBLEM, spec$trial[[x + 1]], fut$p[i], fut$U[i, , ])$gain
}
exact_one <- function(spec, truth) {
  if (is.null(spec$trial)) return(policy_value(PROBLEM, spec$policy, truth))
  px <- trial_probs(N_TRIAL, truth)                          # what the trial shows, under this truth
  -C_TRIAL + sum(vapply(0:N_TRIAL, function(x)
    px[x + 1] * policy_value(PROBLEM, spec$trial[[x + 1]], c(truth[[1]] + x, truth[[2]] + N_TRIAL - x)), numeric(1)))
}

results <- list(); spreads <- list()
for (tn in names(TRUTHS)) {
  fut <- futures[[tn]]; truth <- TRUTHS[[tn]]$truth
  known_gain <- vapply(seq_len(N_FUTURES), function(i)
    play_future(PROBLEM, table_policy(solve_mdp(PROBLEM, fut$p[i])$policy), fut$p[i], fut$U[i, , ])$gain, numeric(1))
  mid <- (seq_len(2000) - 0.5) / 2000
  known_exact <- mean(vapply(mid, function(p) solve_mdp(PROBLEM, p)$value, numeric(1)) * stats::dbeta(mid, truth[[1]], truth[[2]]))
  rows <- list()
  for (pn in names(POLICIES)) {
    spec <- POLICIES[[pn]]
    gain <- vapply(seq_len(N_FUTURES), function(i) play_one(spec, fut, i), numeric(1))
    ex <- exact_one(spec, truth)
    s <- summarise_gains(gain, known_gain)
    if (abs(s[["mean"]] - ex) > 4 * s[["se"]] + 1e-9) stop("FAIL-FAST: ", pn, " on ", tn, ": futures mean ", round(s[["mean"]], 4),
                                                         " is not within 4 standard errors of the exact value ", round(ex, 4), call. = FALSE)
    rows[[pn]] <- data.frame(truth = tn, policy = pn, label = spec$label, exact = ex, mean = s[["mean"]], se = s[["se"]],
                             regret = s[["regret"]], regret_exact = known_exact - ex, chance_of_loss = s[["chance_of_loss"]],
                             chance_big_loss = s[["chance_big_loss"]], worst_tenth = s[["worst_tenth"]])
    spreads[[paste(tn, pn)]] <- list(truth = tn, policy = pn,
                                     quantiles = as.list(stats::quantile(gain, c(0.05, 0.1, 0.25, 0.5, 0.75, 0.9, 0.95), names = FALSE)))
    cat(sprintf("  %-9s %-32s exact %7.4f  futures %7.4f (se %.4f)  regret %.4f  P(loss) %.3f  worst tenth %7.3f\n",
                tn, spec$label, ex, s[["mean"]], s[["se"]], s[["regret"]], s[["chance_of_loss"]], s[["worst_tenth"]]))
  }
  ks <- summarise_gains(known_gain, known_gain)
  rows[["known"]] <- data.frame(truth = tn, policy = "known", label = "Knowing the rate (benchmark)", exact = known_exact,
                                mean = ks[["mean"]], se = ks[["se"]], regret = 0, regret_exact = 0,
                                chance_of_loss = ks[["chance_of_loss"]], chance_big_loss = ks[["chance_big_loss"]],
                                worst_tenth = ks[["worst_tenth"]])
  stopifnot(abs(ks[["mean"]] - known_exact) < 4 * ks[["se"]])
  results[[tn]] <- do.call(rbind, rows)
}
summary_table <- do.call(rbind, results); rownames(summary_table) <- NULL
stopifnot(all(summary_table$exact[summary_table$policy == "pomdp" & summary_table$truth == "borrowed"] >=
              summary_table$exact[summary_table$truth == "borrowed" & !summary_table$policy %in% c("pomdp_trial", "rolling_trial", "rolling_scenario_trial", "known")] - 1e-9))

# ---- 4. compute time ----------------------------------------------------------------------------
cat("==== 4. compute time\n")

st <- attr(POLICIES$rolling$policy, "stats")
ss <- attr(POLICIES$rolling_scenario$policy, "stats")
timing <- list(mip_solves = st$solves, mip_seconds_per_solve = st$seconds / st$solves,
               scenario_solves = ss$solves, scenario_seconds_per_solve = ss$seconds / ss$solves,
               pomdp_seconds = pomdp_seconds, qlearning_seconds = learner$seconds,
               qlearning_episodes = q$episodes)
cat("rolling MIP:", st$solves, "solves, mean", round(1000 * timing$mip_seconds_per_solve, 1), "ms each;",
    "POMDP:", round(pomdp_seconds, 3), "s once; Q-learning:", round(learner$seconds, 1), "s for", q$episodes, "episodes\n")

# ---- 5. one future, every loop ------------------------------------------------------------------
cat("==== 5. one future, every loop\n")

# the future traced in d10_rolling.R: seed 2026, the first of 200 futures with a rate near 0.6
example_futures <- make_futures(PROBLEM, 200, PRIOR, seed = 2026)
pick <- which(example_futures$p > 0.55 & example_futures$p < 0.65)[1]
show_plots <- function(p) if (length(p)) paste(p, collapse = "+") else "none"
example <- do.call(rbind, lapply(c("plan_once", "rule", "rolling", "rolling_scenario", "pomdp", "qlearning"), function(pn) {
  r <- play_future(PROBLEM, POLICIES[[pn]]$policy, example_futures$p[pick], example_futures$U[pick, , ])
  do.call(rbind, lapply(r$log, function(l) data.frame(policy = pn, label = POLICIES[[pn]]$label, year = l$year,
    record = sprintf("%d of %d", PROBLEM$size[l$set_before + 1], PROBLEM$size[l$set_before + 1] + l$failures_before),
    planted = show_plots(l$planted), established = show_plots(l$established), gain_total = r$gain)))
}))
print(example)

# ---- 6. write -----------------------------------------------------------------------------------
cat("==== 6. write 90_support/data/sim/d10_compare.json\n")

out <- list(futures = N_FUTURES, truths = lapply(TRUTHS, function(t) list(label = t$label, a = t$truth[[1]], b = t$truth[[2]])),
            buy_trial = list(rolling = buy_roll, pomdp = buy_pomdp, scenario = buy_scen), summary = summary_table, spreads = unname(spreads),
            timing = timing, example = list(future = pick, rate = example_futures$p[pick], rows = example),
            seconds = proc.time()[["elapsed"]] - started)
writeLines(jsonlite::toJSON(out, auto_unbox = TRUE, digits = NA, dataframe = "rows"), file.path("90_support", "data", "sim", "d10_compare.json"), useBytes = TRUE)
cat("done in", round(out$seconds, 1), "s\n")
