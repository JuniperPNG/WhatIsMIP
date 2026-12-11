# =================================================================================================
# c4_learning.R — what learning is worth in a two-region restoration programme, computed exactly
# =================================================================================================
# ROLE     Module C4's worked example, stripped down to its learning problem. Each year `n` sites
#          are restored, each in the upland or the lowland. A site establishes or fails. Beliefs are
#          counts, as in the worked example: a record of 14 established of 20 tried means a believed
#          rate of 14 / 20. Each year's results are added to the counts. The aim is the most
#          established sites over the whole programme.
#          Three policies are compared, each by its EXACT expected total under the beliefs: every
#          possible sequence of results is weighed by its probability (the beta-binomial model, in
#          which the counts are the two parameters of a beta distribution). Nothing is random.
#            resolve  each year, put every site where the believed rate is higher (re-solving with
#                     today's beliefs, as if they were certain)
#            trial    the same, but always keep one site in the other region
#            best     the best policy, found by dynamic programming: each year's split is chosen
#                     knowing what it will teach
# USAGE    Rscript 90_support/R/simulations/c4_learning.R  (from the course folder; about a minute)
# OUTPUT   90_support/data/sim/c4_learning.csv: one row per belief setting and programme length
# =================================================================================================

# ---- the chance of x established out of k tried, given counts a (established) and b (failed) ----
established_probs <- function(k, a, b) {
  x <- 0:k
  choose(k, x) * exp(lbeta(a + x, b + k - x) - lbeta(a, b))
}

# ---- exact expected totals of the three policies, by working backwards from the last year -------
# A state is what has been added to the counts so far: upland established and failed (yu, zu),
# lowland established and failed (xl, wl). At the start of year t they add up to n * (t - 1).
learning_values <- function(upland, lowland, n, years) {
  stopifnot(length(upland) == 2, length(lowland) == 2, all(c(upland, lowland) > 0),
            n >= 1, years >= 1, n == round(n), years == round(years))
  N <- n * years
  rules <- c("resolve", "trial", "best")
  blank <- function() setNames(lapply(rules, function(r) array(0, dim = rep(N + 1, 4))), rules)
  after <- blank()                                   # value of the years still to come
  first_lowland <- NA_integer_
  for (t in years:1) {
    now <- blank()
    S <- n * (t - 1)
    for (yu in 0:S) for (zu in 0:(S - yu)) for (xl in 0:(S - yu - zu)) {
      wl <- S - yu - zu - xl
      ua <- upland[1] + yu; ub <- upland[2] + zu; la <- lowland[1] + xl; lb <- lowland[2] + wl
      worth <- function(k, later) {                  # k sites in the lowland, n - k in the upland
        pl <- established_probs(k, la, lb)
        pu <- established_probs(n - k, ua, ub)
        stopifnot(abs(sum(pl) - 1) < 1e-12, abs(sum(pu) - 1) < 1e-12)
        nxt <- outer(0:k, 0:(n - k), function(x, y)
          later[cbind(yu + y, zu + n - k - y, xl + x, wl + k - x) + 1])
        sum(outer(pl, pu) * (outer(0:k, 0:(n - k), "+") + nxt))
      }
      lowland_ahead <- la / (la + lb) > ua / (ua + ub)
      at <- cbind(yu, zu, xl, wl) + 1
      now$resolve[at] <- worth(if (lowland_ahead) n else 0, after$resolve)
      now$trial[at]   <- worth(if (lowland_ahead) n - 1 else 1, after$trial)
      every_k <- vapply(0:n, worth, numeric(1), later = after$best)
      now$best[at] <- max(every_k)
      if (t == 1) first_lowland <- which.max(every_k) - 1L
    }
    after <- now
  }
  c(resolve = after$resolve[1, 1, 1, 1], trial = after$trial[1, 1, 1, 1],
    best = after$best[1, 1, 1, 1], first_lowland = first_lowland)
}

# ---- three belief settings, programmes of 1 to 10 years, 4 sites a year ------------------------
settings <- list(
  list(name = "worked example", upland = c(14, 6), lowland = c(2, 2)),   # 14 of 20, 2 of 4
  list(name = "weaker evidence", upland = c(7, 3), lowland = c(1, 1)),   # 7 of 10, 1 of 2
  list(name = "close contest", upland = c(3, 2), lowland = c(1, 1)))     # 3 of 5, 1 of 2
sites_per_year <- 4

started <- Sys.time()
out <- do.call(rbind, lapply(settings, function(s) {
  do.call(rbind, lapply(1:10, function(Y) {
    v <- learning_values(s$upland, s$lowland, sites_per_year, Y)
    data.frame(setting = s$name, upland_established = s$upland[1], upland_tried = sum(s$upland),
               lowland_established = s$lowland[1], lowland_tried = sum(s$lowland),
               sites_per_year = sites_per_year, years = Y,
               resolve = v[["resolve"]], trial = v[["trial"]], best = v[["best"]],
               first_lowland = v[["first_lowland"]])
  }))
}))

# a one-year programme has nothing to learn for: re-solving is best, and both equal n x best rate
one <- out[out$years == 1, ]
stopifnot(all(abs(one$best - one$resolve) < 1e-12),
          all(abs(one$resolve - sites_per_year * pmax(one$upland_established / one$upland_tried,
                                                      one$lowland_established / one$lowland_tried)) < 1e-12),
          all(out$best >= out$resolve - 1e-12), all(out$best >= out$trial - 1e-12))

write.csv(out, "90_support/data/sim/c4_learning.csv", row.names = FALSE)
print(transform(out[, c("setting", "years", "resolve", "trial", "best", "first_lowland")],
                resolve = round(resolve, 4), trial = round(trial, 4), best = round(best, 4)))
cat("seconds:", round(as.numeric(difftime(Sys.time(), started, units = "secs")), 1), "\n")
