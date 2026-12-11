# =================================================================================================
# d10_qlearning.R — lab D10, loop 3: tabular Q-learning on the farm's simulator
# =================================================================================================
# AIM      Let a learner find a policy by trial and error, with no model of the farm in hand, only a
#          simulator to play. Measure what it needs (episodes) and what it cannot show by itself
#          (how far it is from the best policy). Here the best policy is known exactly from
#          d10_pomdp.R's method, so the learner can be judged; in a real problem it could not be
# CONTEXT  90_support/R/loops.R: q_learning() keeps a table Q[year, set, failures, action] and moves
#          each entry towards what was earned plus the best entry of the next state. At checkpoints
#          the greedy policy is scored exactly (every run of establishments weighed by its
#          probability)
# WORKFLOW 1. the target: the best policy's exact value
#          2. five learners with the failure count in their state, 300,000 episodes each
#          3. three learners that keep no count of failures
#          4. the simulator matters: the five learners scored on the stress truth, and one learner
#             trained on that truth
#          5. one learner given ten times the episodes, and the decisions where learners go wrong,
#             with the exact value of each choice against the value the learner believes
# INPUTS   90_support/R/course_helpers.R, 90_support/R/coffee.R, 90_support/R/loops.R (all invented
#          data)
# OUTPUTS  90_support/data/sim/d10_qlearning.json (curves, counts, and each learner's final table,
#          which d10_compare.R plays on the common futures)
# USAGE    Rscript 90_support/R/simulations/d10_qlearning.R
#          (from the course folder; about nine minutes)
# READING  Values are gains over sun coffee for twelve years, in $1,000, after planting costs.
#          "Episodes" are simulated programmes of four planting years
# =================================================================================================

source("90_support/R/course_helpers.R")
source("90_support/R/coffee.R")
source("90_support/R/loops.R")
started <- proc.time()[["elapsed"]]

PROBLEM <- loops_problem()
PRIOR <- PROBLEM$prior; STRESS <- PROBLEM$settings$stress
EPISODES <- 300000
CHECKPOINTS <- c(1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000, 300000)
SEEDS <- 1:5

# ---- 1. the target ------------------------------------------------------------------------------
cat("==== 1. the target: the best policy, exactly\n")

POMDP <- solve_pomdp(PROBLEM)
best <- table_policy(POMDP$policy)
best_tab <- policy_table(PROBLEM, best)
best_stress <- solve_pomdp(PROBLEM, STRESS)$value
cat("best expected gain", round(POMDP$value, 4), "; built for the borrowed belief but meeting the stress truth",
    round(policy_value(PROBLEM, best, STRESS), 4), "; built for the stress truth", round(best_stress, 4), "\n")

# the states the best policy actually visits, from year 1 on (others never arise under it)
visited_by <- function(tab) {
  seen <- array(FALSE, dim(tab)); frontier <- data.frame(E = 0L, f = 0L)
  for (t in seq_len(PROBLEM$T)) {
    nxt <- list()
    for (r in seq_len(nrow(frontier))) {
      E <- frontier$E[r]; f <- frontier$f[r]; seen[t, E + 1, f + 1] <- TRUE
      a <- PROBLEM$acts[[tab[t, E + 1, f + 1]]]
      nxt[[r]] <- data.frame(E = bitwOr(E, a$outcomes), f = f + a$k - a$j)
    }
    frontier <- unique(do.call(rbind, nxt))
  }
  seen
}
on_path <- visited_by(best_tab)

# ---- 2. learners with the failure count in their state ------------------------------------------
cat("==== 2. Q-learning with the failure count in the state\n")

learners <- lapply(SEEDS, function(sd) {
  r <- q_learning(PROBLEM, EPISODES, seed = sd, checkpoints = CHECKPOINTS)
  possible <- !is.na(r$table)
  r$differ_all <- sum(possible & r$table != best_tab, na.rm = TRUE)
  r$differ_path <- sum(on_path & r$table != best_tab, na.rm = TRUE)
  r$final <- utils::tail(r$curve$value, 1)
  r$stress <- policy_value(PROBLEM, table_policy(r$table), STRESS)
  cat("  seed", sd, ":", round(r$seconds, 1), "s; value", round(r$final, 4), "(best", round(POMDP$value, 4), ");",
      r$unvisited, "of", r$states, "states never visited,", r$rarely, "visited fewer than 10 times;",
      r$differ_path, "of", sum(on_path), "decisions on the best policy's path differ\n")
  r
})
curves <- do.call(rbind, lapply(learners, function(r) cbind(seed = r$seed, memory = "full", r$curve)))
finals <- vapply(learners, function(r) r$final, numeric(1))
stopifnot(all(finals <= POMDP$value + 1e-9))                     # no policy beats the best one

# ---- 3. learners that keep no count of failures -------------------------------------------------
cat("==== 3. Q-learning without the failure count\n")

forgetful <- lapply(1:3, function(sd) {
  r <- q_learning(PROBLEM, EPISODES, seed = 100 + sd, memory = "no_failures", checkpoints = CHECKPOINTS)
  r$final <- utils::tail(r$curve$value, 1)
  cat("  seed", 100 + sd, ":", round(r$seconds, 1), "s; value", round(r$final, 4), "\n")
  r
})
curves <- rbind(curves, do.call(rbind, lapply(forgetful, function(r) cbind(seed = r$seed, memory = "no_failures", r$curve))))

# ---- 4. the simulator matters -------------------------------------------------------------------
cat("==== 4. the simulator matters\n")

on_stress <- q_learning(PROBLEM, EPISODES, seed = 201, sim_prior = STRESS, checkpoints = EPISODES, eval_truth = STRESS)
cat("trained on the borrowed belief, scored on the stress truth:", paste(round(vapply(learners, function(r) r$stress, numeric(1)), 3), collapse = ", "), "\n")
cat("trained on the stress truth, scored on it:", round(utils::tail(on_stress$curve$value, 1), 4), "(best for it", round(best_stress, 4), ")\n")

# ---- 5. ten times the episodes ------------------------------------------------------------------
cat("==== 5. one learner, ten times the episodes\n")

# every learner above stopped at the same value, below the best; is that a lack of episodes?
LONG_EPISODES <- 10 * EPISODES
long <- q_learning(PROBLEM, LONG_EPISODES, seed = 301, checkpoints = c(EPISODES, 1000000, 2000000, LONG_EPISODES))
long$differ_path <- sum(on_path & long$table != best_tab, na.rm = TRUE)
cat("  seed 301:", round(long$seconds, 1), "s; values at", paste(long$curve$episodes, collapse = ", "), "episodes:",
    paste(round(long$curve$value, 4), collapse = ", "), ";", long$differ_path, "decisions on the best path differ\n")
curves <- rbind(curves, cbind(seed = 301, memory = "full_long", long$curve))

# where the learners go wrong: the exact value of each action, against what a learner believes
action_value <- function(t, E, f, i) {
  a <- PROBLEM$acts[[i]]; pr <- believed_rate(PRIOR[[1]], PRIOR[[2]])(PROBLEM$size[E + 1], f, a)
  E2 <- bitwOr(E, a$outcomes); f2 <- f + a$k - a$j
  -a$cost + sum(pr * (PROBLEM$w[t] * PROBLEM$gain[E2 + 1] + POMDP$V[cbind(t + 1, E2 + 1, f2 + 1)]))
}
first <- learners[[1]]
wrong <- which(on_path & first$table != best_tab, arr.ind = TRUE)
wrong_rows <- do.call(rbind, lapply(seq_len(nrow(wrong)), function(r) {
  t <- wrong[r, 1]; E <- wrong[r, 2] - 1L; f <- wrong[r, 3] - 1L
  b <- best_tab[t, E + 1, f + 1]; l <- first$table[t, E + 1, f + 1]
  data.frame(year = t, shaded = paste(plots_of(E, PROBLEM$n), collapse = "+"), failures = f,
             best = paste(PROBLEM$acts[[b]]$plots, collapse = "+"), best_exact = action_value(t, E, f, b),
             best_learnt = first$Q[t, E + 1, f + 1, b], learner = paste(PROBLEM$acts[[l]]$plots, collapse = "+"),
             learner_exact = action_value(t, E, f, l), learner_learnt = first$Q[t, E + 1, f + 1, l])
}))
print(wrong_rows)

# ---- 6. write -----------------------------------------------------------------------------------
cat("==== 6. write 90_support/data/sim/d10_qlearning.json\n")

flat <- function(tab) list(dim = dim(tab), values = as.vector(tab))
out <- list(
  episodes = EPISODES, checkpoints = CHECKPOINTS, best = POMDP$value, best_stress = best_stress,
  best_on_stress = policy_value(PROBLEM, best, STRESS), path_states = sum(on_path),
  curves = curves,
  learners = lapply(learners, function(r) list(seed = r$seed, seconds = r$seconds, final = r$final, states = r$states,
                                               unvisited = r$unvisited, rarely = r$rarely, differ_all = r$differ_all,
                                               differ_path = r$differ_path, stress = r$stress, table = flat(r$table))),
  forgetful = lapply(forgetful, function(r) list(seed = r$seed, seconds = r$seconds, final = r$final)),
  on_stress = list(seed = 201, final = utils::tail(on_stress$curve$value, 1), seconds = on_stress$seconds),
  long = list(seed = 301, episodes = LONG_EPISODES, seconds = long$seconds, curve = long$curve, differ_path = long$differ_path),
  wrong = wrong_rows,
  seconds = proc.time()[["elapsed"]] - started)
writeLines(jsonlite::toJSON(out, auto_unbox = TRUE, digits = NA, dataframe = "rows"), file.path("90_support", "data", "sim", "d10_qlearning.json"), useBytes = TRUE)
cat("done in", round(out$seconds, 1), "s\n")
