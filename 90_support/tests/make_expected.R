# =================================================================================================
# make_expected.R — the reference answers the JavaScript figures are tested against
# =================================================================================================
# ROLE     Solve every instance in 90_support/data/instances.yml with HiGHS and write the answers to
#          90_support/tests/expected.json. 90_support/tests/test_lp2d.js then checks that the
#          figures' own maths (90_support/assets/js/lp2d.js) reproduces them.
# USAGE    Rscript 90_support/tests/make_expected.R
#          (run from the course folder, after editing instances)
# =================================================================================================

suppressPackageStartupMessages({
  library(yaml)
  library(jsonlite)
  library(highs)
})

if (!file.exists("_quarto.yml")) stop("FAIL-FAST: run this from the course folder.", call. = FALSE)
# YAML treats a bare y or n as TRUE or FALSE. Our instances have a variable called y, so keep it.
yaml_keep_yn <- list("bool#yes" = function(x) if (x %in% c("y", "Y")) x else TRUE,
                         "bool#no"  = function(x) if (x %in% c("n", "N")) x else FALSE)
instances <- yaml::read_yaml(file.path("90_support", "data", "instances.yml"), handlers = yaml_keep_yn)

# ---- one HiGHS solve of a two-variable instance -------------------------------------------------
solve_one <- function(inst, types = c("C", "C"), cons = inst$cons) {
  A   <- do.call(rbind, lapply(cons, function(k) as.numeric(k$a)))
  b   <- vapply(cons, function(k) as.numeric(k$b), numeric(1))
  op  <- vapply(cons, function(k) k$op, character(1))
  lhs <- ifelse(op == "<=", -Inf, b)
  rhs <- ifelse(op == ">=", Inf, b)
  r <- highs::highs_solve(L = as.numeric(inst$c), lower = c(0, 0), upper = c(Inf, Inf),
                          A = A, lhs = lhs, rhs = rhs, types = types,
                          maximum = identical(inst$sense, "max"),
                          control = highs::highs_control(log_to_console = FALSE))
  if (!identical(r$status_message, "Optimal")) {
    return(list(status = tolower(r$status_message)))
  }
  out <- list(status = "optimal", x = r$primal_solution[1], y = r$primal_solution[2],
              value = r$objective_value)
  if (all(types == "C")) {
    out$duals <- as.list(stats::setNames(r$solver_msg$row_dual, vapply(cons, function(k) k$id, "")))
  }
  out
}

with_rhs <- function(cons, id, b) {
  lapply(cons, function(k) { if (identical(k$id, id)) k$b <- b; k })
}

expected <- list()
for (id in names(instances)) {
  inst <- instances[[id]]
  e <- list(lp = solve_one(inst))

  # whole-number or mixed version
  if (isTRUE(inst$integer)) e$ip <- solve_one(inst, types = c("I", "I"))
  if (!is.null(inst$types)) e$ip <- solve_one(inst, types = ifelse(unlist(inst$types) == "C", "C", "I"))

  # sweep of one right-hand side: the "value function"
  if (!is.null(inst$sweep)) {
    s  <- inst$sweep
    bs <- seq(s$from, s$to, by = s$step)
    e$sweep <- list(
      cons = s$cons, b = bs,
      lp = vapply(bs, function(b) solve_one(inst, cons = with_rhs(inst$cons, s$cons, b))$value, 0),
      ip = vapply(bs, function(b) solve_one(inst, types = c("I", "I"),
                                            cons = with_rhs(inst$cons, s$cons, b))$value, 0)
    )
  }

  # sweep of a big-M coefficient (the second coefficient of one constraint is -M)
  if (!is.null(inst$bigm)) {
    Ms <- as.numeric(unlist(inst$bigm$check))
    with_m <- function(M) lapply(inst$cons, function(k) {
      if (identical(k$id, inst$bigm$cons)) k$a <- c(k$a[[1]], -M)
      k
    })
    types <- ifelse(unlist(inst$types) == "C", "C", "I")
    e$bigm <- list(
      M   = Ms,
      lp  = vapply(Ms, function(M) solve_one(inst, cons = with_m(M))$value, 0),
      mip = vapply(Ms, function(M) solve_one(inst, types = types, cons = with_m(M))$value, 0)
    )
  }
  expected[[id]] <- e
}

writeLines(jsonlite::toJSON(list(instances = instances, expected = expected),
                            auto_unbox = TRUE, digits = NA, pretty = TRUE, null = "null"),
           file.path("90_support", "tests", "expected.json"))
message(sprintf("[expected] %d instances solved with HiGHS %s -> 90_support/tests/expected.json",
                length(instances), as.character(utils::packageVersion("highs"))))
