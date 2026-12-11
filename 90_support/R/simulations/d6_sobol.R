# =================================================================================================
# d6_sobol.R — which inputs of lab D3's coffee model matter, all varied at once
# =================================================================================================
# ROLE     Lab D6's global sensitivity analysis. Four inputs of the coffee model are varied together
#          over plausible ranges: the kernel's strength (e0), how far it reaches (phi), the cap, and
#          the yearly toll of shade trees. Two outputs are recorded for every combination:
#            best     the best income the model can reach with those inputs (re-solved each time)
#            regret   how much the plan chosen with the default inputs falls short of that best
#          Sobol indices for both are computed with 90_support/R/sensitivity.R. The runs are cached in
#          90_support/data/sim/d6_runs.csv, so a second run of this script re-uses every solve
#          already done.
# USAGE    Rscript 90_support/R/simulations/d6_sobol.R        (from the course folder; about 5 minutes)
# OUTPUT   90_support/data/sim/d6_runs.csv (one row per input combination) and
#          90_support/data/sim/d6_sobol.csv
# =================================================================================================

source("90_support/R/course_helpers.R")
source("90_support/R/coffee.R")
source("90_support/R/sensitivity.R")

land    <- make_coffee_landscape(seed = 3, n_side = 10)
budget  <- 15
default <- solve_coffee(land, budget)
lower   <- c(e0 = 0.2, phi = 1.0, cap = 0.35, shade_loss = 0.05)
upper   <- c(e0 = 0.5, phi = 2.0, cap = 0.65, shade_loss = 0.15)
design  <- sobol_design(n = 96, lower, upper, seed = 6)

cache_file <- file.path("90_support", "data", "sim", "d6_runs.csv")
cache <- if (file.exists(cache_file)) utils::read.csv(cache_file) else NULL
from_cache <- if (is.null(cache)) 0 else nrow(cache)
key_of <- function(x) paste(sprintf("%.10f", x), collapse = "|")

evaluate <- function(X) {
  t(apply(X, 1, function(x) {
    key <- key_of(x)
    if (!is.null(cache) && key %in% cache$key) {
      hit <- cache[match(key, cache$key), ]
      return(c(best = hit$best, regret = hit$regret))
    }
    rules <- coffee_rules
    rules[names(x)] <- as.list(x)
    r <- solve_coffee(land, budget, rules = rules)
    if (r$status != "Optimal") stop("FAIL-FAST: a combination did not solve: ", r$status, call. = FALSE)
    regret <- r$value - coffee_score(land, default$plan, rules)$income
    cache <<- rbind(cache, data.frame(key = key, e0 = x[["e0"]], phi = x[["phi"]], cap = x[["cap"]],
                                       shade_loss = x[["shade_loss"]], best = r$value, regret = regret))
    c(best = r$value, regret = regret)
  }))
}

t0 <- proc.time()[["elapsed"]]
fA <- evaluate(design$A); fB <- evaluate(design$B)
fAB <- lapply(design$AB, evaluate)
utils::write.csv(cache, cache_file, row.names = FALSE)
out <- rbind(cbind(output = "best", sobol_indices(fA[, "best"], fB[, "best"], sapply(fAB, function(m) m[, "best"]))),
             cbind(output = "regret", sobol_indices(fA[, "regret"], fB[, "regret"], sapply(fAB, function(m) m[, "regret"]))))
utils::write.csv(out, file.path("90_support", "data", "sim", "d6_sobol.csv"), row.names = FALSE)
cat(sprintf("[d6] %d model runs in the cache (%d new) in %.0f s\n", nrow(cache), nrow(cache) - from_cache, proc.time()[["elapsed"]] - t0))
print(out)
