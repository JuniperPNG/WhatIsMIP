# =================================================================================================
# d10_lag.R — lab D10, follow-up 2: the lag before shade trees act is unknown too
# =================================================================================================
# AIM      The lab so far took the lag as known (3 years). Here it is unknown as well as the
#          establishment rate, over a range invented for the lab (2 to 10 years): which of the two
#          is worth more to learn before planting, can the farm learn the lag in time to use it,
#          and how do the rolling loops cope?
# CONTEXT  90_support/R/loops.R, section 9: solve_joint() adds two numbers to the state, the first year
#          anything established and whether the lag has been seen; until the first shaded plot
#          starts to act, the farm knows only that the lag is longer than the years waited
# WORKFLOW 1. check: with the lag known to be 3, the joint solver equals the main lab's
#          2. both unknown: the best policy, and its first years as a tree
#          3. what each unknown is worth: perfect information on the lag alone, on the rate alone,
#             and on both (partial and full EVPI)
#          4. the rolling MIP and the scenario MIP, planning with the expected lag, scored exactly
# INPUTS   90_support/R/course_helpers.R, 90_support/R/coffee.R, 90_support/R/loops.R (all invented
#          data)
# OUTPUTS  90_support/data/sim/d10_lag.json
# USAGE    Rscript 90_support/R/simulations/d10_lag.R  (from the course folder; about four minutes)
# READING  Values are gains over sun coffee for twelve years, in $1,000, after planting costs
# =================================================================================================

source("90_support/R/course_helpers.R")
source("90_support/R/coffee.R")
source("90_support/R/loops.R")
started <- proc.time()[["elapsed"]]

PROBLEM <- loops_problem()
PRIOR <- PROBLEM$prior
LAGS <- LOOPS_LAGS$lags; LAG_PRIOR <- LOOPS_LAGS$prior
show_plots <- function(p) if (length(p)) paste(p, collapse = "+") else "none"

# ---- 1. check -----------------------------------------------------------------------------------
cat("==== 1. check against the main lab\n")

only3 <- solve_joint(PROBLEM, lags = 3, lag_prior = 1, rate_prior = PRIOR)
main <- solve_pomdp(PROBLEM)
stopifnot(abs(only3$value - main$value) < 1e-9)
cat("lag known to be 3: joint solver", round(only3$value, 4), "= main lab", round(main$value, 4), "\n")

# ---- 2. both unknown ----------------------------------------------------------------------------
cat("==== 2. both unknown\n")

t0 <- proc.time()[["elapsed"]]
both <- solve_joint(PROBLEM, LAGS, LAG_PRIOR, rate_prior = PRIOR)
both_seconds <- proc.time()[["elapsed"]] - t0
first <- PROBLEM$acts[[both$policy[1, 1, 1, 1, 1]]]$plots
cat("best expected gain", round(both$value, 4), "; year 1 plants", show_plots(first), "; solved in", round(both_seconds, 1), "s\n")

# the first three years as a tree, with the chance of each record and the lag belief
tree <- list(); frontier <- data.frame(E = 0L, f = 0L, t0 = 0L, code = 0L, prob = 1)
for (t in 1:3) {
  nxt <- list()
  for (r in seq_len(nrow(frontier))) {
    E <- frontier$E[r]; f <- frontier$f[r]; t0r <- frontier$t0[r]; code <- frontier$code[r]; s <- PROBLEM$size[E + 1]
    bel <- lag_belief(LAGS, LAG_PRIOR, t, t0r, code)
    a <- PROBLEM$acts[[both$policy[t, E + 1, f + 1, t0r + 1, code + 1]]]
    tree[[length(tree) + 1]] <- data.frame(year = t, record = sprintf("%d of %d", s, s + f), shaded = show_plots(plots_of(E, PROBLEM$n)),
                                           chance = frontier$prob[r], expected_lag = sum(bel * LAGS), plants = show_plots(a$plots))
    pa <- exp(lbeta(PRIOR[[1]] + s + a$j, PRIOR[[2]] + f + a$k - a$j) - lbeta(PRIOR[[1]] + s, PRIOR[[2]] + f))
    for (o in seq_along(a$outcomes)) {
      E2 <- bitwOr(E, a$outcomes[o]); t02 <- if (t0r == 0 && E2 != 0) t else t0r
      for (li in which(bel > 0)) {
        code2 <- if (code > 0) code else if (t02 > 0 && LAGS[li] <= t - t02) li else 0
        nxt[[length(nxt) + 1]] <- data.frame(E = E2, f = f + a$k - a$j[o], t0 = t02, code = code2, prob = frontier$prob[r] * pa[o] * bel[li])
      }
    }
  }
  frontier <- aggregate(prob ~ E + f + t0 + code, data = do.call(rbind, nxt), FUN = sum)
}
tree <- do.call(rbind, tree)
print(tree)
# at the start of year 4 the lag can have been seen only if it is 2 years and something took in year 1
seen_by_4 <- sum(frontier$prob[frontier$code > 0])
stopifnot(abs(sum(frontier$prob) - 1) < 1e-12, all(LAGS[frontier$code[frontier$code > 0]] == 2), all(frontier$t0[frontier$code > 0] == 1))
cat("chance the lag is seen before the last planting year:", round(seen_by_4, 3), "\n")

# ---- 3. what each unknown is worth --------------------------------------------------------------
cat("==== 3. partial and full value of perfect information\n")

lag_known <- vapply(LAGS, function(L) { q <- PROBLEM; q$w <- year_weights(q$horizon, q$T, L); solve_pomdp(q, PRIOR)$value }, numeric(1))
GRID <- (seq_len(60) - 0.5) / 60
weights <- stats::dbeta(GRID, PRIOR[[1]], PRIOR[[2]]); weights <- weights / sum(weights)
rate_known <- vapply(GRID, function(p) solve_joint(PROBLEM, LAGS, LAG_PRIOR, p_known = p)$value, numeric(1))
both_known <- vapply(LAGS, function(L) { q <- PROBLEM; q$w <- year_weights(q$horizon, q$T, L)
                                         sum(weights * vapply(GRID, function(p) solve_mdp(q, p)$value, numeric(1))) }, numeric(1))
value_of <- c(lag = sum(LAG_PRIOR * lag_known) - both$value, rate = sum(weights * rate_known) - both$value,
              both = sum(LAG_PRIOR * both_known) - both$value)
print(data.frame(lag = LAGS, best_if_lag_known = lag_known))
print(round(value_of, 4))
stopifnot(all(value_of >= -1e-9), value_of[["lag"]] <= value_of[["both"]] + 1e-9, value_of[["rate"]] <= value_of[["both"]] + 1e-9)

# ---- 4. the rolling loops, planning with the expected lag ---------------------------------------
cat("==== 4. the rolling loops when both are unknown\n")

roll_mip  <- solve_joint(PROBLEM, LAGS, LAG_PRIOR, rate_prior = PRIOR, choose = joint_rolling_choose(PROBLEM, LAGS, PRIOR, "mip"))$value
roll_scen <- solve_joint(PROBLEM, LAGS, LAG_PRIOR, rate_prior = PRIOR, choose = joint_rolling_choose(PROBLEM, LAGS, PRIOR, "scenario"))$value
cat("rolling MIP", round(roll_mip, 4), "; rolling scenario MIP", round(roll_scen, 4), "; best", round(both$value, 4), "\n")
stopifnot(roll_mip <= both$value + 1e-9, roll_scen <= both$value + 1e-9)

# ---- 5. write -----------------------------------------------------------------------------------
cat("==== 5. write 90_support/data/sim/d10_lag.json\n")

out <- list(lags = LAGS, lag_prior = LAG_PRIOR, check = list(joint = only3$value, main = main$value),
            both = list(value = both$value, year1 = first, seconds = both_seconds), tree = tree, seen_by_4 = seen_by_4,
            lag_known = data.frame(lag = LAGS, value = lag_known), value_of = as.list(value_of),
            rolling = list(mip = roll_mip, scenario = roll_scen), seconds = proc.time()[["elapsed"]] - started)
writeLines(jsonlite::toJSON(out, auto_unbox = TRUE, digits = NA, dataframe = "rows"), file.path("90_support", "data", "sim", "d10_lag.json"), useBytes = TRUE)
cat("done in", round(out$seconds, 1), "s\n")
