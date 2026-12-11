# =================================================================================================
# d10_pomdp.R — lab D10, loop 2: the whole sequence solved exactly, rate known (MDP) and not (POMDP)
# =================================================================================================
# AIM      Solve lab D10's farm exactly by backward induction (value iteration over a finite
#          horizon): first with the establishment rate known, a Markov decision process; then with
#          the rate unknown and believed to follow the borrowed Beta(3, 2), a partially observable
#          Markov decision process whose belief states are the farm's counts. Then say what
#          information is worth, and how fast the number of states grows with the farm
# CONTEXT  90_support/R/loops.R: backward_induction() applies the Bellman equation to every possible
#          state (year, set of established plots, failures so far). Nothing is sampled: every
#          possible run of establishments is weighed by its probability
# WORKFLOW 1. the best policy for every known rate, and the rate at which planting starts to pay
#          2. the best policy for the borrowed belief, written out as a decision tree
#          3. what information is worth: perfect knowledge of the rate (EVPI), and the value of
#             planning to learn compared with re-planning on today's estimate
#          4. a trial before planting: its exact value to the best policy
#          5. how the states grow: counts for farms of 2 to 100 plots, and solve times for 2 to 16
# INPUTS   90_support/R/course_helpers.R, 90_support/R/coffee.R, 90_support/R/loops.R (all invented
#          data)
# OUTPUTS  90_support/data/sim/d10_pomdp.json
# USAGE    Rscript 90_support/R/simulations/d10_pomdp.R
#          (from the course folder; about two and a half minutes)
# READING  Values are gains over sun coffee for twelve years, in $1,000, after planting costs
# =================================================================================================

source("90_support/R/course_helpers.R")
source("90_support/R/coffee.R")
source("90_support/R/loops.R")
started <- proc.time()[["elapsed"]]

PROBLEM <- loops_problem()
PRIOR <- PROBLEM$prior
show_plots <- function(plots) if (length(plots)) paste(plots, collapse = "+") else "none"

# ---- 1. the best policy for every known rate ----------------------------------------------------
cat("==== 1. known rate: a Markov decision process for each rate\n")

RATES <- seq(0, 1, by = 0.01)
known <- do.call(rbind, lapply(RATES, function(p) {
  sol <- solve_mdp(PROBLEM, p)
  data.frame(rate = p, value = sol$value, year1 = show_plots(PROBLEM$acts[[sol$policy[1, 1, 1]]]$plots),
             year1_count = PROBLEM$acts[[sol$policy[1, 1, 1]]]$k)
}))
flip <- known$rate[which(known$year1_count > 0)[1]]
cat("planting in year 1 starts to pay at a known rate of", flip, "\n")
print(known[known$rate %in% c(0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1), ])
stopifnot(all(diff(known$value) >= -1e-9))                     # a better rate can never hurt

# ---- 2. the best policy for the borrowed belief -------------------------------------------------
cat("==== 2. unknown rate: the belief-state solution (POMDP)\n")

t0 <- proc.time()[["elapsed"]]
POMDP <- solve_pomdp(PROBLEM)
pomdp_seconds <- proc.time()[["elapsed"]] - t0
best <- table_policy(POMDP$policy)
cat("best expected gain", round(POMDP$value, 4), "in", round(pomdp_seconds, 3), "s; year 1 plants",
    show_plots(PROBLEM$acts[[best(1, 0L, 0)]]$plots), "\n")

# the policy for the first three years as a tree: every record the farm can have, how likely it is
# under the borrowed belief, and what the policy does next
tree <- list(); frontier <- data.frame(E = 0L, f = 0L, prob = 1)
for (t in 1:3) {
  nxt <- list()
  for (r in seq_len(nrow(frontier))) {
    E <- frontier$E[r]; f <- frontier$f[r]; s <- PROBLEM$size[E + 1]
    a <- PROBLEM$acts[[best(t, E, f)]]
    tree[[length(tree) + 1]] <- data.frame(year = t, record = sprintf("%d of %d", s, s + f),
                                           shaded = show_plots(plots_of(E, PROBLEM$n)), chance = frontier$prob[r],
                                           belief = (PRIOR[[1]] + s) / (sum(PRIOR) + s + f), plants = show_plots(a$plots))
    pr <- believed_rate(PRIOR[[1]], PRIOR[[2]])(s, f, a)
    for (o in seq_along(a$outcomes)) nxt[[length(nxt) + 1]] <- data.frame(E = bitwOr(E, a$outcomes[o]), f = f + a$k - a$j[o], prob = frontier$prob[r] * pr[o])
  }
  frontier <- aggregate(prob ~ E + f, data = do.call(rbind, nxt), FUN = sum)
}
tree <- do.call(rbind, tree)
print(tree)
stopifnot(abs(sum(tree$chance[tree$year == 3]) - 1) < 1e-12)

# ---- 3. what information is worth ---------------------------------------------------------------
cat("==== 3. value of information and of planning to learn\n")

# perfect information: the planner learns the rate before year 1. Its value is the average over the
# borrowed belief of the best value with the rate known, minus the best value without it. The best
# value with the rate known has a kink wherever the best first move changes, so the average is taken
# by the midpoint rule on 2,000 rates, and checked against R's adaptive integration from 0.3, below
# which planting never pays (the value is exactly zero there)
mid <- (seq_len(2000) - 0.5) / 2000
know_rate <- mean(vapply(mid, function(p) solve_mdp(PROBLEM, p)$value, numeric(1)) * stats::dbeta(mid, PRIOR[[1]], PRIOR[[2]]))
integrand <- Vectorize(function(p) solve_mdp(PROBLEM, p)$value * stats::dbeta(p, PRIOR[[1]], PRIOR[[2]]))
know_rate_check <- stats::integrate(integrand, 0.3, 1, rel.tol = 1e-6, subdivisions = 1000L, stop.on.error = FALSE)$value
stopifnot(all(known$value[known$rate <= 0.3] == 0), abs(know_rate - know_rate_check) < 1e-3)
evpi <- know_rate - POMDP$value
cat("knowing the rate from the start:", round(know_rate, 4), "; best without:", round(POMDP$value, 4), "; EVPI", round(evpi, 4), "\n")

exact_model <- policy_value(PROBLEM, ce_exact_policy(PROBLEM, "shrunk"))
rolling_mip <- policy_value(PROBLEM, rolling_policy(PROBLEM, "shrunk"))
cat("re-planning on today's estimate, exact model:", round(exact_model, 4), "; with the MIP:", round(rolling_mip, 4), "\n")
cat("planning to learn adds", round(POMDP$value - exact_model, 4), "; the MIP's fractions of a plot cost", round(exact_model - rolling_mip, 4), "\n")

# ---- 4. a trial before planting -----------------------------------------------------------------
cat("==== 4. a trial before planting, valued by the best policy\n")

n_trial <- PROBLEM$settings$trial_size; c_trial <- PROBLEM$settings$trial_cost
trial <- trial_evsi(n_trial, PRIOR, function(prior) solve_pomdp(PROBLEM, prior)$value)
cat("trial of", n_trial, "patches: EVSI", round(trial$evsi, 4), "against a cost of", c_trial, "; share of EVPI",
    round(trial$evsi / evpi, 3), "\n")
trial_rows <- data.frame(established = 0:n_trial, chance = trial$px, belief = (PRIOR[[1]] + 0:n_trial) / (sum(PRIOR) + n_trial),
                         value = trial$values,
                         year1 = vapply(0:n_trial, function(x) show_plots(PROBLEM$acts[[solve_pomdp(PROBLEM, c(PRIOR[[1]] + x, PRIOR[[2]] + n_trial - x))$policy[1, 1, 1]]]$plots), ""))
print(trial_rows)
stopifnot(trial$evsi >= -1e-12, trial$evsi <= evpi + 1e-9)

# ---- 5. how the states grow ---------------------------------------------------------------------
cat("==== 5. growth of the state space\n")

growth <- data.frame(plots = c(2, 4, 6, 8, 10, 12, 14, 16, 20, 30, 55, 100))
growth$sets <- 2^growth$plots
growth$states <- vapply(growth$plots, count_states, numeric(1), crew = PROBLEM$crew, T = PROBLEM$T)
growth$actions <- vapply(growth$plots, function(n) sum(choose(n, 0:PROBLEM$crew)), numeric(1))
growth$seconds <- NA_real_
for (h in 1:8) {
  s <- PROBLEM$settings
  s$corner <- c(col = 1, row = 11 - h); s$width <- 2; s$height <- h     # columns 1 and 2 are all coffee
  t0 <- proc.time()[["elapsed"]]
  pr_h <- loops_problem(s)
  sol_h <- solve_pomdp(pr_h)
  growth$seconds[growth$plots == 2 * h] <- proc.time()[["elapsed"]] - t0
  cat("  farm of", 2 * h, "plots:", growth$states[growth$plots == 2 * h], "states,", round(growth$seconds[growth$plots == 2 * h], 2),
      "s (best gain", round(sol_h$value, 3), ")\n")
}
landscape_states <- count_states(55, 10, PROBLEM$T)
landscape_actions <- sum(choose(55, 0:10))
print(growth)

# ---- 6. write -----------------------------------------------------------------------------------
cat("==== 6. write 90_support/data/sim/d10_pomdp.json\n")

out <- list(known = known, flip = flip, pomdp_value = POMDP$value, pomdp_seconds = pomdp_seconds,
            year1 = PROBLEM$acts[[best(1, 0L, 0)]]$plots, tree = tree,
            know_rate = know_rate, evpi = evpi, exact_model = exact_model, rolling_mip = rolling_mip,
            trial = list(size = n_trial, cost = c_trial, evsi = trial$evsi, rows = trial_rows),
            growth = growth, landscape_states = landscape_states, landscape_actions = landscape_actions,
            seconds = proc.time()[["elapsed"]] - started)
writeLines(jsonlite::toJSON(out, auto_unbox = TRUE, digits = NA, dataframe = "rows"), file.path("90_support", "data", "sim", "d10_pomdp.json"), useBytes = TRUE)
cat("done in", round(out$seconds, 1), "s\n")
