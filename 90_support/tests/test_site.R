# =================================================================================================
# test_site.R — guard for 90_support/R/site.R, the restoration site of theory modules B14, B15 and B16
# =================================================================================================
# USAGE   Rscript 90_support/tests/test_site.R        (from the course folder; under a minute)
# WHY     Three pages and three figures rest on these solvers. Each check ties one method to another
#         that must agree with it (value iteration, policy iteration and both linear programmes;
#         alpha vectors and a fine grid), to a number worked out by hand (Bayes' rule), or to what
#         the theory says must happen (one budget makes one state mix two actions; a learner that
#         never explores never plants)
# =================================================================================================

suppressPackageStartupMessages(source("90_support/R/course_helpers.R"))
source("90_support/R/site.R")

fails <- character(0)
check <- function(name, ok) if (!isTRUE(ok)) fails <<- c(fails, name)
near  <- function(a, b, tol) isTRUE(length(a) == length(b) && all(abs(a - b) < tol))

prob <- site_problem()
OPT  <- c(D = "plant", Y = "maintain", E = "wait")

# ---- 1. three ways to the same answer -----------------------------------------------------------
vi <- value_iteration(prob)
check("value iteration: V(D) is 34.382", near(vi$V[["D"]], 34.382, 1e-3))
check("value iteration: plant when degraded, maintain when young", identical(vi$policy, OPT))
pit <- policy_iteration(prob)
check("policy iteration agrees with value iteration", near(pit$V, vi$V, 1e-8) && identical(pit$policy, vi$policy))
check("evaluating the best policy gives its values", near(policy_evaluation(prob, OPT), vi$V, 1e-8))
check("the primal linear programme gives the same values", near(mdp_lp_values(prob), vi$V, 1e-6))

# ---- 2. the dual linear programme: occupation measures and a budget ------------------------------
free <- mdp_lp(prob)
occ  <- free$occupation
check("dual LP: its value is V(D)", near(free$value, vi$V[["D"]], 1e-6))
check("dual LP: discounted occupation adds up to 1 / (1 - 0.95) = 20", near(sum(occ$x), 20, 1e-6))
top <- vapply(names(OPT), function(s) occ$a[occ$s == s][which.max(occ$x[occ$s == s])], character(1))
check("dual LP: each state's most-used action is value iteration's", identical(top, OPT))
check("the free policy's benefit is 44.938", near(free$benefit, 44.938, 1e-3))
at_free <- mdp_lp(prob, budget = free$spending)
check("a budget equal to the free policy's spending gives the same benefit", near(at_free$benefit, free$benefit, 1e-6))
check("a budget equal to the free policy's spending mixes nothing",
      all(abs(at_free$occupation$share) < 1e-6 | abs(at_free$occupation$share - 1) < 1e-6))
share <- function(r, s, a) r$occupation$share[r$occupation$s == s & r$occupation$a == a]
tight <- mdp_lp(prob, budget = 0.8 * free$spending)
check("80 per cent budget: plant in 40.3 per cent of degraded years", near(share(tight, "D", "plant"), 0.4034, 1e-3))
check("80 per cent budget: every young planting is still maintained", near(share(tight, "Y", "maintain"), 1, 1e-9))
mixing <- vapply(c("D", "Y", "E"), function(s) {
  v <- tight$occupation$share[tight$occupation$s == s]
  any(v > 1e-6 & v < 1 - 1e-6)
}, logical(1))
check("80 per cent budget: exactly one state mixes two actions", sum(mixing) == 1)
h <- 0.01 * free$spending
slope <- (mdp_lp(prob, budget = 0.8 * free$spending + h)$benefit - mdp_lp(prob, budget = 0.8 * free$spending - h)$benefit) / (2 * h)
check("the budget's price is the slope of benefit against budget", tight$budget_price > 0 && near(tight$budget_price, slope, 1e-3))

# ---- 3. the hidden site: Bayes' rule, worked by hand ---------------------------------------------
# from p = 0.5 a year left alone gives D 0.675, Y 0.225, E 0.1; no canopy leaves 0.225 / 0.9 = 0.25;
# a survey that finds nothing keeps D 0.675 and Y 0.225 * 0.2 = 0.045, so 0.045 / 0.72 = 0.0625
hp <- hidden_site(prob)
check("left alone, no canopy: belief 0.5 becomes 0.25", near(belief_update(hp, 0.5, "wait", "none"), 0.25, 1e-12))
check("a survey finds nothing: belief 0.5 becomes 0.0625", near(belief_update(hp, 0.5, "survey", "not found"), 0.0625, 1e-12))
check("a survey finds seedlings: belief becomes 1", near(belief_update(hp, 0.5, "survey", "found"), 1, 1e-12))
check("a perfect survey that finds nothing: belief exactly 0",
      identical(belief_update(hidden_site(prob, detect = 1), 0.5, "survey", "not found"), 0))
err <- tryCatch({ belief_update(hidden_site(prob, detect = 0), 0.5, "survey", "found"); "" },
                error = function(e) conditionMessage(e))
check("an observation that cannot happen stops with a clear message",
      grepl("FAIL-FAST: that observation cannot happen from this belief", err, fixed = TRUE))

# ---- 4. alpha vectors against a fine grid --------------------------------------------------------
al <- pomdp_alpha(hp)
gr <- pomdp_grid(hp)
ps <- seq(0, 1, by = 0.1)
check("alpha vectors agree with a fine grid within 0.001",
      max(abs(al$value(ps) - stats::approx(gr$p, gr$V, xout = ps)$y)) < 1e-3)
check("three regions: replant, then survey, then maintain", identical(al$regions$action, c("replant", "survey", "maintain")))
check("not seeing the state costs value: V(p = 0) is below V(D) in view", al$value(0) < vi$V[["D"]])
check("the canopy's value is consistent with V(p = 0)",
      near(al$VE, (3 + 0.95 * 0.02 * al$value(0)) / (1 - 0.95 * 0.98), 1e-6))
vv <- al$value(seq(0, 1, by = 0.01))
check("the value is convex in the belief", all(diff(diff(vv)) > -1e-9))
blind <- pomdp_alpha(hidden_site(prob, detect = 0))
check("a survey that can find nothing is never chosen", !("survey" %in% blind$regions$action))
free_perfect <- pomdp_alpha(hidden_site(prob, survey_cost = 0, detect = 1))
check("no NaN at the extremes of cost and detection", all(is.finite(c(blind$value(ps), free_perfect$value(ps)))))

# ---- 5. simulating and learning --------------------------------------------------------------------
sim <- simulate_site(prob, function(s) OPT[[s]], years = 60, seed = 1)
check("a simulated future has one row a year and only allowed actions",
      nrow(sim) == 60 && all(mapply(function(s, a) a %in% prob$actions[[s]], sim$state, sim$action)))
ql <- learn_site(prob, episodes = 3000, method = "q", epsilon = 0.1, years = 40, seed = 1)
check("Q-learning with exploration finds the best policy", identical(ql$policy, OPT))
stuck <- learn_site(prob, episodes = 1000, method = "q", epsilon = 0, years = 40, seed = 1, checkpoints = c(250, 500, 1000))
check("with no exploration it never plants, and stays well below the best",
      stuck$policy[["D"]] == "wait" && all(stuck$curve$value_D < vi$V[["D"]] - 5))
eps_greedy <- function(eps) {                  # the 0.2-greedy version of the best policy
  m <- matrix(0, 3, 3, dimnames = list(c("D", "Y", "E"), c("wait", "plant", "maintain")))
  m["D", c("plant", "wait")] <- c(1 - eps / 2, eps / 2); m["Y", c("maintain", "wait")] <- c(1 - eps / 2, eps / 2); m["E", "wait"] <- 1
  m
}
V_eps <- policy_evaluation(prob, eps_greedy(0.2))
q_eps <- site_reward(prob, "D", "plant") + 0.95 * sum(prob$P$plant["D", ] * V_eps)
q_opt <- vi$Q$D[["plant"]]
# the two values are only 1.1 apart, so the learners need enough data for their noise to be well
# below half of that (3,000 episodes left Q-learning between the two on 30 November)
sarsa <- learn_site(prob, episodes = 10000, method = "sarsa", epsilon = 0.2, years = 40, seed = 1)
qlrn  <- learn_site(prob, episodes = 10000, method = "q", epsilon = 0.2, years = 40, seed = 1)
check("SARSA learns the value of the exploring policy it follows",
      abs(sarsa$Q["D", "plant"] - q_eps) < abs(sarsa$Q["D", "plant"] - q_opt))
check("Q-learning learns the value of the best policy", abs(qlrn$Q["D", "plant"] - q_opt) < abs(qlrn$Q["D", "plant"] - q_eps))
half <- learn_site(prob, episodes = 300, step_power = 0.5, years = 40, seed = 2)
check("a step-size exponent of 0.5 runs without NaN", all(is.finite(half$Q[!is.na(half$Q)])))

if (length(fails)) {
  cat("FAILED:\n", paste0("  - ", fails, "\n"), sep = "")
  quit(status = 1)
}
cat("site.R: all checks passed\n")
