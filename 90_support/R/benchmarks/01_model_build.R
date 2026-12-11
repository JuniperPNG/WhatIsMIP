# =================================================================================================
# 01_model_build.R — how long does it take R to WRITE the model down, before any solving?
# =================================================================================================
# ROLE     Builds the same model three ways at four sizes and times each:
#            1. ompr, one constraint at a time in a for loop
#            2. ompr, each family of constraints in one vectorised call
#            3. a sparse matrix built directly (what a solver actually receives)
#          Feeds module B8. The page reads the CSV; it never runs this script.
# USAGE    Rscript 90_support/R/benchmarks/01_model_build.R  (from the course folder; a few minutes)
# OUTPUT   90_support/data/timings/model_build.csv, 90_support/data/timings/machine.yml
# LIMITS   If one way takes more than `cap_seconds` at a size, larger sizes are skipped for it
#          and recorded as "skipped".
# =================================================================================================

source("90_support/R/course_helpers.R")
source("90_support/R/benchmarks/00_machine.R")
suppressPackageStartupMessages({ library(ompr) })

cap_seconds <- 60
sizes       <- c(6, 10, 14, 18)        # landscape side: 36, 100, 196 and 324 sites
n_species   <- 30

# ---- the three ways ----------------------------------------------------------------------------

build_ompr <- function(land, budget, reward, vectorised) {
  n    <- nrow(land$sites)
  S    <- land$n_species
  pres <- land$presence
  cost <- land$sites$cost
  pr   <- build_clumped_cover(land, budget, reward)$pairs
  p1   <- pr[, 1]
  p2   <- pr[, 2]
  np   <- nrow(pr)
  m <- MIPModel() |>
    add_variable(x[i], i = 1:n, type = "binary") |>
    add_variable(z[s], s = 1:S, type = "binary") |>
    add_variable(w[p], p = 1:np, type = "binary") |>
    set_objective(sum_over(z[s], s = 1:S) + reward * sum_over(w[p], p = 1:np), "max") |>
    add_constraint(sum_over(cost[i] * x[i], i = 1:n) <= budget)
  if (vectorised) {
    m <- m |>
      add_constraint(z[s] <= sum_over(pres[i, s] * x[i], i = 1:n), s = 1:S) |>
      add_constraint(w[p] <= x[p1[p]], p = 1:np) |>
      add_constraint(w[p] <= x[p2[p]], p = 1:np)
  } else {
    for (s in 1:S) m <- add_constraint(m, z[s] <= sum_over(pres[i, s] * x[i], i = 1:n))
    for (p in 1:np) {
      m <- add_constraint(m, w[p] <= x[p1[p]])
      m <- add_constraint(m, w[p] <= x[p2[p]])
    }
  }
  # turning the model into the matrices a solver needs is part of the job
  cons <- ompr::extract_constraints(m)
  obj  <- ompr::objective_function(m)
  invisible(list(rows = nrow(cons$matrix), cols = ncol(cons$matrix)))
}

ways <- list(
  "ompr, one constraint at a time" = function(land, budget, reward) build_ompr(land, budget, reward, FALSE),
  "ompr, vectorised"               = function(land, budget, reward) build_ompr(land, budget, reward, TRUE),
  "sparse matrix, built directly"  = function(land, budget, reward) {
    p <- build_clumped_cover(land, budget, reward)
    invisible(list(rows = nrow(p$A), cols = ncol(p$A)))
  }
)

# ---- timing ------------------------------------------------------------------------------------

results <- list()
skip    <- setNames(rep(FALSE, length(ways)), names(ways))
for (ns in sizes) {
  land   <- make_landscape(seed = 1, n_side = ns, n_species = n_species)
  budget <- round(0.12 * sum(land$sites$cost))
  for (way in names(ways)) {
    if (skip[[way]]) {
      results[[length(results) + 1]] <- data.frame(way = way, n_side = ns, sites = ns^2, rows = NA, cols = NA,
                                                   seconds = NA, note = "skipped: the previous size took over the cap")
      next
    }
    t0  <- proc.time()[["elapsed"]]
    dim <- tryCatch(ways[[way]](land, budget, 0.25), error = function(e) list(rows = NA, cols = NA, err = conditionMessage(e)))
    secs <- proc.time()[["elapsed"]] - t0
    results[[length(results) + 1]] <- data.frame(way = way, n_side = ns, sites = ns^2, rows = dim$rows, cols = dim$cols,
                                                 seconds = round(secs, 3),
                                                 note = if (!is.null(dim$err)) paste("error:", dim$err) else "")
    message(sprintf("%-32s side %2d: %7.2f s", way, ns, secs))
    if (secs > cap_seconds) skip[[way]] <- TRUE
  }
}
results <- do.call(rbind, results)

dir.create(file.path("90_support", "data", "timings"), recursive = TRUE, showWarnings = FALSE)
write.csv(results, file.path("90_support", "data", "timings", "model_build.csv"), row.names = FALSE)
write_machine_file()
message("[benchmark 01] wrote 90_support/data/timings/model_build.csv")
