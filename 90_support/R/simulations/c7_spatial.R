# =================================================================================================
# c7_spatial.R — the slow spatial models of module C7, solved once and stored
# =================================================================================================
# ROLE     1. A boundary-penalty sweep on a 10 by 10 landscape with 30 species, each needing 30% of
#             its occurrences protected. Six penalties, each solved to a proven optimum.
#          2. Neighbour rules (at least 1 and at least 2 chosen neighbours) on the same landscape.
#          3. Contiguity by a flow formulation: first checked against every possible plan on a
#             4 by 4 landscape, then solved on an 8 by 8 landscape with 20 species.
# USAGE    Rscript 90_support/R/simulations/c7_spatial.R        (from the course folder; a few minutes)
# OUTPUT   90_support/data/sim/c7_penalties.csv, 90_support/data/sim/c7_neighbours.csv,
#          90_support/data/sim/c7_contiguity.csv
#          Timings depend on the computer; the page quotes plans, costs and boundaries, which do not.
# =================================================================================================

source("90_support/R/course_helpers.R")
source("90_support/R/spatial.R")

collapse <- function(sel) paste(sel, collapse = " ")

# ---- 1. boundary penalties ----------------------------------------------------------------------
land   <- make_landscape(seed = 7, n_side = 10, n_species = 30)
target <- ceiling(0.3 * colSums(land$presence))
penalties <- c(0, 0.25, 0.5, 1, 2, 4)
pen <- do.call(rbind, lapply(penalties, function(b) {
  r <- solve_boundary(land, target, b)
  data.frame(penalty = b, sites = length(r$selected), cost = r$cost, boundary = r$boundary,
             seconds = round(r$seconds, 2), nodes = r$nodes, selected = collapse(r$selected))
}))
write.csv(pen, "90_support/data/sim/c7_penalties.csv", row.names = FALSE)
print(pen[, 1:6])

# ---- 2. neighbour rules ---------------------------------------------------------------------------
nb <- do.call(rbind, lapply(c(1, 2), function(k) {
  r <- solve_neighbours(land, target, k)
  data.frame(k = k, sites = length(r$selected), cost = r$cost, boundary = r$boundary,
             seconds = round(r$seconds, 2), nodes = r$nodes, selected = collapse(r$selected))
}))
write.csv(nb, "90_support/data/sim/c7_neighbours.csv", row.names = FALSE)
print(nb[, 1:6])

# ---- 3. contiguity ------------------------------------------------------------------------------
tiny   <- make_landscape(seed = 2, n_side = 4, n_species = 6)
tpairs <- grid_pairs(4)
best <- Inf; best_sel <- integer(0)
for (code in 1:(2^16 - 1)) {                                   # every plan on the 4 by 4 grid
  sel <- which(bitwAnd(code, 2^(0:15)) > 0)
  if (any(colSums(tiny$presence[sel, , drop = FALSE]) == 0)) next
  cst <- sum(tiny$sites$cost[sel])
  if (cst < best && is_one_patch(sel, tpairs)) { best <- cst; best_sel <- sel }
}
tf <- solve_contiguous(tiny$sites$cost, tiny$presence, rep(1, 6), tpairs)
tfree <- plan_min_set(tiny)
big <- make_landscape(seed = 4, n_side = 8, n_species = 20)
bpairs <- grid_pairs(8)
bf <- solve_contiguous(big$sites$cost, big$presence, rep(1, 20), bpairs)
bfree <- plan_min_set(big)
con <- data.frame(
  case = c("4x4 every plan checked", "4x4 flow model", "4x4 no contiguity rule", "8x8 flow model", "8x8 no contiguity rule"),
  cost = c(best, tf$cost, tfree$cost, bf$cost, bfree$cost),
  one_patch = c(is_one_patch(best_sel, tpairs), is_one_patch(tf$selected, tpairs), is_one_patch(tfree$selected, tpairs),
                is_one_patch(bf$selected, bpairs), is_one_patch(bfree$selected, bpairs)),
  sites = c(length(best_sel), length(tf$selected), length(tfree$selected), length(bf$selected), length(bfree$selected)),
  seconds = round(c(NA, tf$seconds, tfree$seconds, bf$seconds, bfree$seconds), 2),
  nodes = c(NA, tf$nodes, tfree$nodes, bf$nodes, bfree$nodes),
  selected = c(collapse(best_sel), collapse(tf$selected), collapse(tfree$selected), collapse(bf$selected), collapse(bfree$selected)))
write.csv(con, "90_support/data/sim/c7_contiguity.csv", row.names = FALSE)
print(con[, 1:6])
