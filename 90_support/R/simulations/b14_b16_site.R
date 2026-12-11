# =================================================================================================
# b14_b16_site.R — reference values of the restoration site, for the figures of B14, B15 and B16
# =================================================================================================
# AIM      The three figures do their arithmetic in the browser. This script stores what R
#          computes for the same site, so that 90_support/tests/test_widgets.js can check the
#          browser against it: value iteration at four discount factors, the four fixed policies'
#          values, the budget curve, and the hidden site's alpha vectors at four settings of the
#          survey
# CONTEXT  90_support/R/site.R (all invented numbers; see
#          _design/2026-11-30-b14-b16-sequential-decisions-design.md)
# WORKFLOW 1. the site and the hidden site, as the figures receive them
#          2. value iteration at gamma 0.8, 0.9, 0.95 and 0.99, with the first 30 sweeps at 0.95
#          3. the exact values of the four fixed policies
#          4. the budget curve: benefit, planting share and the budget's price
#          5. the hidden site at four survey settings
#          6. write 90_support/data/sim/site_reference.json
# INPUTS   90_support/R/course_helpers.R, 90_support/R/site.R
# OUTPUTS  90_support/data/sim/site_reference.json
# USAGE    Rscript 90_support/R/simulations/b14_b16_site.R
#          (from the course folder; about half a minute)
# READING  Values are habitat points discounted by the factor shown; shares are of the years spent
#          in a state
# =================================================================================================

suppressPackageStartupMessages(source("90_support/R/course_helpers.R"))
source("90_support/R/site.R")
started <- proc.time()[["elapsed"]]

PROB <- site_problem()
GAMMAS <- c(0.8, 0.9, 0.95, 0.99)
SURVEYS <- list(c(cost = 0.3, detect = 0.8), c(cost = 0.3, detect = 0.95), c(cost = 0.6, detect = 0.8), c(cost = 0.3, detect = 0))
BELIEFS <- seq(0, 1, by = 0.1)

# ---- 1. the site, as the figures receive it --------------------------------------------------------
cat("==== 1. the site\n")
hp <- hidden_site(PROB)
site <- list(states = PROB$states, actions = PROB$actions, P = lapply(PROB$P, unname), benefit = as.list(PROB$benefit),
             cost = as.list(PROB$cost), gamma = PROB$gamma)
hidden <- list(actions = hp$actions, T = lapply(hp$T, unname), cost = as.list(hp$cost), detect = hp$detect,
               canopy_stays = PROB$P$wait["E", "E"])
cat("  states", paste(site$states, collapse = ", "), "; hidden actions", paste(hidden$actions, collapse = ", "), "\n")

# ---- 2. value iteration at four discount factors ----------------------------------------------------
cat("==== 2. value iteration\n")
mdp <- lapply(GAMMAS, function(g) {
  p <- PROB; p$gamma <- g
  v <- value_iteration(p, keep = (g == 0.95))
  cat("  gamma", g, ":", v$iterations, "sweeps; V", paste(round(v$V, 3), collapse = " "), ";", paste(v$policy, collapse = " "), "\n")
  out <- list(gamma = g, V = as.list(v$V), policy = as.list(v$policy), iterations = v$iterations)
  if (g == 0.95) out$history <- unname(v$history[1:30, ])
  out
})

# ---- 3. the four fixed policies ---------------------------------------------------------------------
cat("==== 3. the four fixed policies\n")
policies <- list()
for (d in c("wait", "plant")) for (y in c("wait", "maintain")) {
  pol <- c(D = d, Y = y, E = "wait")
  V <- policy_evaluation(PROB, pol)
  policies[[paste(d, y, sep = "|")]] <- as.list(V)
  cat("  D", d, "Y", y, ": V(D)", round(V[["D"]], 3), "\n")
}
stopifnot(abs(max(vapply(policies, function(v) v$D, numeric(1))) - mdp[[3]]$V$D) < 1e-8)

# ---- 4. the budget curve ------------------------------------------------------------------------------
cat("==== 4. the budget curve\n")
free <- mdp_lp(PROB)
budget <- do.call(rbind, lapply(seq(0, 1, by = 0.05) * free$spending, function(B) {
  r <- mdp_lp(PROB, budget = B)
  occ <- r$occupation
  data.frame(budget = B, benefit = r$benefit, plant_share = occ$share[occ$s == "D" & occ$a == "plant"],
             maintain_share = occ$share[occ$s == "Y" & occ$a == "maintain"], price = r$budget_price)
}))
print(round(budget[c(1, 5, 9, 13, 17, 21), ], 3), row.names = FALSE)

# ---- 5. the hidden site at four survey settings ----------------------------------------------------------
cat("==== 5. the hidden site\n")
pomdp <- lapply(SURVEYS, function(sv) {
  a <- pomdp_alpha(hidden_site(PROB, survey_cost = sv[["cost"]], detect = sv[["detect"]]))
  cat("  survey cost", sv[["cost"]], "detection", sv[["detect"]], ":", paste(a$regions$action, collapse = " / "),
      "; breaks", paste(round(utils::head(a$regions$to, -1), 4), collapse = ", "), "\n")
  list(cost = sv[["cost"]], detect = sv[["detect"]], alphas = a$alphas, regions = a$regions, VE = a$VE,
       values = a$value(BELIEFS), iterations = a$iterations)
})

# ---- 6. write -----------------------------------------------------------------------------------------
cat("==== 6. write 90_support/data/sim/site_reference.json\n")
out <- list(site = site, hidden = hidden, beliefs = BELIEFS, mdp = mdp, policies = policies,
            budget = list(free_spending = free$spending, free_benefit = free$benefit, rows = budget),
            pomdp = pomdp, seconds = proc.time()[["elapsed"]] - started)
writeLines(jsonlite::toJSON(out, auto_unbox = TRUE, digits = NA, dataframe = "rows"), file.path("90_support", "data", "sim", "site_reference.json"),
           useBytes = TRUE)
cat("done in", round(out$seconds, 1), "s\n")
