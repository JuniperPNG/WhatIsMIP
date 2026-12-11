# =================================================================================================
# closed_loop.R — module C4's restoration programme with misread monitoring and partial follow-through
# =================================================================================================
# WHY      Module C4 compared re-planning rules in a world where every outcome is recorded without
#          error and every planned site is restored. Module C12 tests the same rules when monitoring
#          sometimes misreads an outcome and crews reach only part of each year's plan.
# NEEDS    90_support/R/course_helpers.R and 90_support/R/programme.R (plan_programme, plan_value,
#          believed_rate)
# RULE     programme.R is not changed; this file adds one function beside it.
# =================================================================================================

#' Carry out the programme in one possible world, with two kinds of real-world friction.
#'   misread      chance that a site's outcome is recorded wrongly (established read as failed,
#'                or failed read as established)
#'   carried_out  chance that a site planned for a year is actually restored that year; a site
#'                that is not goes back to the pool, and its money is not spent
#'   strategy, tolerance, horizon, budget, prior: as in run_programme() of 90_support/R/programme.R
#'   luck, luck_read, luck_do: random numbers drawn once, so every rule meets the same world
#' Returns what the programme truly earned and how often the plan changed.
run_with_friction <- function(sites, truth, strategy = c("fixed", "yearly", "trigger"), budget, horizon, prior,
                              tolerance = 0.02, misread = 0, carried_out = 1,
                              luck = stats::runif(nrow(sites)), luck_read = stats::runif(nrow(sites)),
                              luck_do = matrix(stats::runif(nrow(sites) * horizon), nrow(sites), horizon),
                              first = NULL) {
  strategy <- match.arg(strategy)
  n <- nrow(sites)
  establishes <- luck < truth[sites$region]
  recorded    <- ifelse(luck_read < misread, !establishes, establishes)         # what monitoring writes down
  belief <- prior
  tried  <- rep(FALSE, n)
  plan   <- if (is.null(first)) plan_programme(sites, seq_len(horizon), believed_rate(belief), budget, horizon)$year else first
  earned <- 0; replans <- 0
  for (t in seq_len(horizon)) {
    rate <- believed_rate(belief)
    if (t > 1 && strategy != "fixed") {
      open  <- which(!tried)
      fresh <- plan_programme(sites[open, ], t:horizon, rate, budget, horizon)
      shortfall <- (fresh$value - plan_value(sites[open, ], plan[open], rate, horizon)) / fresh$value
      if (strategy == "yearly" || shortfall > tolerance) {
        if (any(!mapply(identical, plan[open], fresh$year))) replans <- replans + 1
        plan[open] <- fresh$year
      }
    }
    planned <- which(!is.na(plan) & plan == t & !tried)
    done    <- planned[luck_do[planned, t] < carried_out]
    plan[setdiff(planned, done)] <- NA                                            # not reached: back to the pool
    tried[done] <- TRUE
    earned <- earned + sum(sites$benefit[done] * establishes[done]) * (horizon - t + 1)
    for (g in names(belief)) {
      seen <- done[sites$region[done] == g]
      belief[[g]] <- belief[[g]] + c(sum(recorded[seen]), sum(!recorded[seen]))
    }
  }
  list(earned = earned, replans = replans)
}
