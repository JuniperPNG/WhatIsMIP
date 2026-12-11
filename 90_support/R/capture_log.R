# =================================================================================================
# capture_log.R — record exactly what HiGHS prints while it solves one model
# =================================================================================================
# ROLE     Module B6 teaches how to read a solver log, so it needs a real one. This script solves
#          one "clumped coverage" model (196 sites, 40 species) with logging on and saves the
#          text. The page reads the saved file; it never runs the solver for this.
# USAGE    Rscript 90_support/R/capture_log.R  (from the course folder; under a minute)
# OUTPUT   90_support/data/logs/highs_clumped_cover.log
# HOW      HiGHS writes its log straight to the console, where R cannot catch it. So this script
#          starts a second copy of itself (the "child") and keeps everything the child prints.
# PRIVACY  Only the solver's own lines are kept, from its first line ("MIP has ...") onward. HiGHS prints no user or machine name.
#          (A Gurobi log would: its licence line names the licensee. Remove it before sharing.)
# =================================================================================================

args <- commandArgs(trailingOnly = TRUE)

if ("--child" %in% args) {
  source("90_support/R/course_helpers.R")
  land  <- make_landscape(seed = 1, n_side = 14, n_species = 40)
  model <- build_clumped_cover(land, budget = round(0.12 * sum(land$sites$cost)), reward = 0.25)
  n     <- length(model$obj)
  invisible(highs::highs_solve(
    L = model$obj, lower = rep(0, n), upper = rep(1, n), A = model$A, lhs = model$lhs, rhs = model$rhs,
    types = rep("I", n), maximum = TRUE,
    control = highs::highs_control(log_to_console = TRUE, threads = 1L, time_limit = 60)
  ))
  quit(save = "no", status = 0)
}

if (!file.exists("_quarto.yml")) stop("FAIL-FAST: run this from the course folder.", call. = FALSE)
out <- system2(file.path(R.home("bin"), "Rscript"), c("90_support/R/capture_log.R", "--child"), stdout = TRUE, stderr = TRUE)
out <- sub("\r$", "", out)
out <- out[nzchar(trimws(out))]                      # the log arrives double-spaced on Windows
start <- grep("^(Running HiGHS|MIP +has|LP +has)", out)[1]
if (is.na(start)) stop("FAIL-FAST: no HiGHS log was captured. Output was:\n", paste(utils::head(out, 20), collapse = "\n"), call. = FALSE)
out <- out[start:length(out)]

dir.create(file.path("90_support", "data", "logs"), recursive = TRUE, showWarnings = FALSE)
writeLines(out, file.path("90_support", "data", "logs", "highs_clumped_cover.log"))
message("[log] ", length(out), " lines -> 90_support/data/logs/highs_clumped_cover.log")
