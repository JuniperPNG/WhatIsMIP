# =================================================================================================
# d5_solvers.R — one model, three solvers, five seeds: what lab D5 reads instead of re-running
# =================================================================================================
# ROLE     Lab D3's coffee model at 14 x 14 plots (three landscapes) is solved by HiGHS, GLPK and
#          Gurobi, each on one thread with a 60-second limit and a gap of zero. HiGHS and Gurobi run
#          five times with different random seeds, to show how much solve times vary for the same
#          model; GLPK has no seed and runs twice. One log from HiGHS and one from Gurobi are kept.
# USAGE    Rscript 90_support/R/benchmarks/d5_solvers.R
#          (from the course folder; about 15 minutes; needs Rglpk and, for the Gurobi rows, the gurobi
#          package with a licence)
# OUTPUT   90_support/data/timings/d5_runs.csv, 90_support/data/logs/d5_highs.log,
#          90_support/data/logs/d5_gurobi.log
# PRIVACY  A Gurobi log names the licence holder and the log file's path (with the user name). Every line mentioning a licence, a registration, a path,
#          a user name or an e-mail address is removed before the log is saved.
# RULE     Run it alone: timings taken while something else runs are not comparable.
# =================================================================================================

args <- commandArgs(trailingOnly = TRUE)
source("90_support/R/course_helpers.R")
source("90_support/R/coffee.R")

instance <- function(seed) {
  land <- make_coffee_landscape(seed = seed, n_side = 14)
  coffee_model(land, budget = round(0.15 * 14^2))
}

# ---- the child: print one HiGHS log to the console, where only a second process can catch it ----
if ("--highs-log" %in% args) {
  m <- instance(3)
  invisible(highs::highs_solve(L = m$obj, lower = 0, upper = m$upper, A = m$A, lhs = m$lhs, rhs = m$rhs,
                               types = m$types, maximum = TRUE,
                               control = highs::highs_control(log_to_console = TRUE, threads = 1L, time_limit = 60,
                                                              mip_rel_gap = 0, random_seed = 1L)))
  quit(save = "no", status = 0)
}

if (!file.exists("_quarto.yml")) stop("FAIL-FAST: run this from the course folder.", call. = FALSE)
suppressPackageStartupMessages(library(Rglpk))
has_gurobi <- requireNamespace("gurobi", quietly = TRUE)

as_rows <- function(m) {                     # lhs <= A x <= rhs as one-sided rows
  eq <- is.finite(m$lhs) & is.finite(m$rhs) & m$lhs == m$rhs
  le <- !eq & is.finite(m$rhs)
  ge <- !eq & is.finite(m$lhs)
  if (any(le & ge)) stop("FAIL-FAST: a row bounded on both sides; split it first.", call. = FALSE)
  list(A = m$A, sense = ifelse(eq, "=", ifelse(le, "<", ">")), rhs = ifelse(eq | le, m$rhs, m$lhs))
}

run_highs <- function(m, seed) {
  t0 <- proc.time()[["elapsed"]]
  r <- highs::highs_solve(L = m$obj, lower = 0, upper = m$upper, A = m$A, lhs = m$lhs, rhs = m$rhs, types = m$types,
                          maximum = TRUE, control = highs::highs_control(log_to_console = FALSE, threads = 1L,
                                                                         time_limit = 60, mip_rel_gap = 0, random_seed = as.integer(seed)))
  list(seconds = proc.time()[["elapsed"]] - t0, status = r$status_message, value = r$objective_value,
       bound = r$info$mip_dual_bound, nodes = r$info$mip_node_count)
}
run_glpk <- function(m) {
  rr <- as_rows(m); n <- length(m$obj)
  dir <- c("=" = "==", "<" = "<=", ">" = ">=")[rr$sense]
  t0 <- proc.time()[["elapsed"]]
  r <- Rglpk_solve_LP(m$obj, rr$A, dir, rr$rhs, types = ifelse(m$types == "I", "I", "C"), max = TRUE,
                      bounds = list(lower = list(ind = seq_len(n), val = rep(0, n)), upper = list(ind = seq_len(n), val = m$upper)),
                      control = list(tm_limit = 60000, verbose = FALSE))
  list(seconds = proc.time()[["elapsed"]] - t0, status = if (r$status == 0) "Optimal" else paste("stopped, code", r$status),
       value = r$optimum, bound = NA, nodes = NA)
}
run_gurobi <- function(m, seed, log = NULL) {
  rr <- as_rows(m)
  model <- list(A = rr$A, obj = m$obj, modelsense = "max", rhs = rr$rhs, sense = rr$sense,
                vtype = ifelse(m$types == "I", "B", "C"), lb = rep(0, length(m$obj)), ub = m$upper)
  params <- list(Threads = 1, TimeLimit = 60, MIPGap = 0, Seed = seed, OutputFlag = if (is.null(log)) 0 else 1)
  if (!is.null(log)) params$LogFile <- log
  t0 <- proc.time()[["elapsed"]]
  r <- gurobi::gurobi(model, params)
  list(seconds = proc.time()[["elapsed"]] - t0, status = r$status, value = r$objval, bound = r$objbound, nodes = r$nodecount)
}

rows <- list()
add <- function(solver, inst, seed, r) rows[[length(rows) + 1]] <<- data.frame(solver = solver, instance = inst, seed = seed,
  seconds = r$seconds, status = r$status, value = r$value, bound = r$bound, nodes = r$nodes)
for (inst in c(3, 5, 8)) {
  m <- instance(inst)
  for (s in 1:5) add("HiGHS", inst, s, run_highs(m, s))
  for (s in 1:2) add("GLPK", inst, s, run_glpk(m))
  if (has_gurobi) for (s in 1:5) add("Gurobi", inst, s, run_gurobi(m, s))
  message("[d5] instance ", inst, " done")
}
runs <- do.call(rbind, rows)
dir.create(file.path("90_support", "data", "timings"), showWarnings = FALSE, recursive = TRUE)
utils::write.csv(runs, file.path("90_support", "data", "timings", "d5_runs.csv"), row.names = FALSE)

# ---- the logs ---------------------------------------------------------------------------------
dir.create(file.path("90_support", "data", "logs"), showWarnings = FALSE, recursive = TRUE)
out <- system2(file.path(R.home("bin"), "Rscript"), c("90_support/R/benchmarks/d5_solvers.R", "--highs-log"), stdout = TRUE, stderr = TRUE)
out <- sub("\r$", "", out); out <- out[nzchar(trimws(out))]
start <- grep("^(Running HiGHS|MIP +has|LP +has)", out)[1]
if (!is.na(start)) writeLines(out[start:length(out)], file.path("90_support", "data", "logs", "d5_highs.log"))
if (has_gurobi) {
  tmp <- tempfile(fileext = ".log")
  invisible(run_gurobi(instance(3), 1, log = tmp))
  g <- readLines(tmp, warn = FALSE)
  g <- g[!grepl("licen|registered|username|user name|@|Academic|WLS|token|LogFile|[\\\\/]Users[\\\\/]", g, ignore.case = TRUE)]
  writeLines(g[nzchar(trimws(g))], file.path("90_support", "data", "logs", "d5_gurobi.log"))
}
message("[d5] wrote ", nrow(runs), " runs")
