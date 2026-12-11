# =================================================================================================
# d10_forest.R — lab D10, follow-up 3: a forest action as well as shade
# =================================================================================================
# AIM      Give the farm a second action, restoring a plot to forest, and watch the exact method's
#          situations multiply: each plot now has three states (sun, shade, forest) instead of two.
#          Then ask whether forest is ever worth it, on the lab's all-coffee farm and on a farm with
#          one plot of open land, where forest costs no coffee
# CONTEXT  90_support/R/loops.R, section 10: forest_problem() and solve_forest(). Forest trees
#          establish with the same unknown rate; a forest plot shelters twice what a shaded one
#          does, but grows no coffee, and costs the plot's cost_forest from lab D3
# WORKFLOW 1. check: with forest priced out of reach, the forest solver equals the main lab's
#          2. the six-plot farm with forest: the best policy, and whether it ever plants forest
#          3. how the problem grew: situations, actions a year, solve time
#          4. a farm with one plot of open land, and whether the best policy replants its forest
#             after a failure
# INPUTS   90_support/R/course_helpers.R, 90_support/R/coffee.R, 90_support/R/loops.R (all invented
#          data)
# OUTPUTS  90_support/data/sim/d10_forest.json
# USAGE    Rscript 90_support/R/simulations/d10_forest.R  (from the course folder; under half a minute)
# READING  Values are gains over sun coffee for twelve years, in $1,000, after planting costs
# =================================================================================================

source("90_support/R/course_helpers.R")
source("90_support/R/coffee.R")
source("90_support/R/loops.R")
started <- proc.time()[["elapsed"]]

show_act <- function(a) if (a$k == 0) "none" else paste0(a$plots, ifelse(a$type == 2, " forest", " shade"), collapse = " + ")

# the actions the best policy takes along every path it can follow, from year 1. With `open`, the
# number of a plot of open land, each row also says whether that plot is still bare and whether
# the policy plants forest on it; forest_on_coffee says whether it plants forest on a coffee plot
path_actions <- function(fp, sol, open = NA) {
  out <- list(); frontier <- data.frame(m = 0L, f = 0L, prob = 1)
  for (t in seq_len(fp$T)) {
    nxt <- list()
    for (r in seq_len(nrow(frontier))) {
      m <- frontier$m[r]; f <- frontier$f[r]; s <- fp$size[m + 1]
      a <- fp$acts[[sol$policy[t, m + 1, f + 1]]]
      out[[length(out) + 1]] <- data.frame(year = t, chance = frontier$prob[r], plants = show_act(a), forest = sum(a$type == 2),
                                           established = s, tried = s + f,
                                           bare = if (is.na(open)) NA else fp$status[m + 1, open] == 0,
                                           forest_on_open = if (is.na(open)) NA else any(a$plots == open & a$type == 2),
                                           forest_on_coffee = any(fp$farm$now[a$plots[a$type == 2]] == "coffee"))
      pr <- exp(lbeta(fp$prior[[1]] + s + a$j, fp$prior[[2]] + f + a$k - a$j) - lbeta(fp$prior[[1]] + s, fp$prior[[2]] + f))
      nxt[[r]] <- data.frame(m = m + a$outcomes, f = f + a$k - a$j, prob = frontier$prob[r] * pr)
    }
    frontier <- aggregate(prob ~ m + f, data = do.call(rbind, nxt), FUN = sum)
  }
  do.call(rbind, out)
}

# ---- 1. check -----------------------------------------------------------------------------------
cat("==== 1. check against the main lab\n")

MAIN <- loops_problem()
main_best <- solve_pomdp(MAIN)
priced_out <- MAIN$farm; priced_out$cost_forest <- 1e6
fp_out <- forest_problem(farm = priced_out)
sol_out <- solve_forest(fp_out)
stopifnot(abs(sol_out$value - main_best$value) < 1e-9)
cat("forest priced out:", round(sol_out$value, 4), "= main lab", round(main_best$value, 4), "\n")

# ---- 2. the six-plot farm with forest -----------------------------------------------------------
cat("==== 2. the six-plot farm, with forest allowed\n")

t0 <- proc.time()[["elapsed"]]
FP <- forest_problem()
build_seconds <- proc.time()[["elapsed"]] - t0
t0 <- proc.time()[["elapsed"]]
sol <- solve_forest(FP)
solve_seconds <- proc.time()[["elapsed"]] - t0
paths <- path_actions(FP, sol)
cat("best expected gain", round(sol$value, 4), "; year 1:", show_act(FP$acts[[sol$policy[1, 1, 1]]]), "; expected forest plantings:",
    sum(paths$chance * paths$forest), "\n")
farm_forest <- data.frame(plot = FP$farm$id, cost_forest = FP$farm$cost_forest,
                          alone_forest = FP$gain[1 + 2 * 3^(0:(FP$n - 1))], alone_shade = FP$gain[1 + 3^(0:(FP$n - 1))])
print(farm_forest)

# ---- 3. how the problem grew --------------------------------------------------------------------
cat("==== 3. growth\n")

# each solve timed five times and the median kept: a single timing on this computer can be ten times
# too long when other jobs run (on 29 November one shade-only solve took 1.09 s against 0.10 s)
time_median <- function(solve, times = 5) median(vapply(seq_len(times), function(i) system.time(solve())[["elapsed"]], numeric(1)))
shade_seconds <- time_median(function() solve_pomdp(MAIN))
solve_seconds <- time_median(function() solve_forest(FP))
growth <- data.frame(model = c("shade only", "shade or forest"),
                     statuses = c(2^MAIN$n, FP$M), situations = c(416, sol$states),
                     actions = c(length(MAIN$acts), length(FP$acts)), seconds = c(shade_seconds, solve_seconds))
print(growth)
stopifnot(sol$states > 416, length(FP$acts) > length(MAIN$acts), sol$value >= main_best$value - 1e-9, solve_seconds > shade_seconds)

# ---- 4. a farm with one plot of open land -------------------------------------------------------
cat("==== 4. a farm with one plot of open land\n")

LAND <- make_coffee_landscape(seed = 3, n_side = 10)
mixed <- LAND[LAND$col >= 3 & LAND$col <= 5 & LAND$row >= 9 & LAND$row <= 10, ]
mixed$landscape_id <- mixed$id; mixed$col <- mixed$col - 2; mixed$row <- mixed$row - 8
mixed <- mixed[order(mixed$row, mixed$col), ]; mixed$id <- seq_len(nrow(mixed)); rownames(mixed) <- NULL
stopifnot(sum(mixed$now == "open") == 1)
mixed_out <- mixed; mixed_out$cost_forest <- 1e6
mx_shade <- solve_forest(forest_problem(farm = mixed_out))
MX <- forest_problem(farm = mixed)
mx <- solve_forest(MX)
mx_paths <- path_actions(MX, mx, open = which(mixed$now == "open"))
cat("open plot:", which(mixed$now == "open"), "; shade only", round(mx_shade$value, 4), "; with forest", round(mx$value, 4),
    "; year 1:", show_act(MX$acts[[mx$policy[1, 1, 1]]]), "; expected forest plantings:", round(sum(mx_paths$chance * mx_paths$forest), 3), "\n")

# does it replant the open plot after a failure? every situation on its paths in which that plot is
# still bare, and the ones in which it plants no forest there
bare <- mx_paths[mx_paths$bare, ]
skipped <- bare[!bare$forest_on_open, c("year", "established", "tried", "chance", "plants")]
cat("open plot still bare in", nrow(bare), "situations on the best paths; forest planted there in", sum(bare$forest_on_open),
    "; forest ever planted on a coffee plot:", any(mx_paths$forest_on_coffee), "\n")
print(skipped, row.names = FALSE)
stopifnot(bare$forest_on_open[bare$year == 1], !any(paths$forest_on_coffee))

# ---- 5. write -----------------------------------------------------------------------------------
cat("==== 5. write 90_support/data/sim/d10_forest.json\n")

out <- list(check = list(priced_out = sol_out$value, main = main_best$value),
            farm = list(value = sol$value, year1 = show_act(FP$acts[[sol$policy[1, 1, 1]]]),
                        forest_plantings = sum(paths$chance * paths$forest), plots = farm_forest),
            growth = growth, build_seconds = build_seconds,
            mixed = list(open_plot = which(mixed$now == "open"), shade_only = mx_shade$value, with_forest = mx$value,
                         year1 = show_act(MX$acts[[mx$policy[1, 1, 1]]]), forest_plantings = sum(mx_paths$chance * mx_paths$forest),
                         replant = list(bare = nrow(bare), forested = sum(bare$forest_on_open), skipped = skipped,
                                        forest_on_coffee = any(mx_paths$forest_on_coffee)),
                         plots = data.frame(plot = mixed$id, now = mixed$now, value = mixed$value, cost_shade = mixed$cost_shade,
                                            cost_forest = mixed$cost_forest)),
            seconds = proc.time()[["elapsed"]] - started)
writeLines(jsonlite::toJSON(out, auto_unbox = TRUE, digits = NA, dataframe = "rows", na = "null"), file.path("90_support", "data", "sim", "d10_forest.json"), useBytes = TRUE)
cat("done in", round(out$seconds, 1), "s\n")
