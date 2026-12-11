# =================================================================================================
# spatial.R — neighbours, boundary length, neighbour rules and contiguity, as models HiGHS solves
# =================================================================================================
# USAGE    source("90_support/R/course_helpers.R"); source("90_support/R/spatial.R")
#          (module C7 and its script)
# CONTENTS grid_pairs()        the map as a list of neighbouring pairs (edge neighbours)
#          boundary_of()       boundary length of a plan: 4 edges per chosen cell, minus 2 per shared edge
#          is_one_patch()      is a plan one connected patch?
#          solve_boundary()    cheapest plan meeting the targets, plus a penalty per edge of boundary
#          solve_neighbours()  the same, with "every chosen cell has at least k chosen neighbours"
#          solve_contiguous()  the same, with "all chosen cells form one patch" (a flow formulation)
# SOLVER   HiGHS, asked for a proven optimum (relative gap 0). Every function checks the status.
# =================================================================================================

#' Neighbouring pairs on a square grid of n_side by n_side cells, numbered as in make_landscape():
#' each pair of cells that share an edge, listed once.
grid_pairs <- function(n_side) {
  id <- matrix(seq_len(n_side^2), n_side, n_side)            # row of the matrix = column of the map
  right <- cbind(as.vector(id[-n_side, ]), as.vector(id[-1, ]))
  up    <- cbind(as.vector(id[, -n_side]), as.vector(id[, -1]))
  rbind(right, up)
}

#' Boundary length of a plan, in cell edges, outer edges of the map included.
boundary_of <- function(selected, pairs, n) {
  x <- seq_len(n) %in% selected
  4 * sum(x) - 2 * sum(x[pairs[, 1]] & x[pairs[, 2]])
}

#' TRUE if the selected cells form one patch through shared edges.
is_one_patch <- function(selected, pairs) {
  if (length(selected) <= 1) return(TRUE)
  seen <- selected[1]
  frontier <- selected[1]
  while (length(frontier) > 0) {
    nb <- unique(c(pairs[pairs[, 1] %in% frontier, 2], pairs[pairs[, 2] %in% frontier, 1]))
    nb <- setdiff(intersect(nb, selected), seen)
    seen <- c(seen, nb)
    frontier <- nb
  }
  length(seen) == length(selected)
}

span_ok <- function(r, what) {
  if (r$status_message != "Optimal") stop("FAIL-FAST: ", what, " ended with status '", r$status_message, "'.", call. = FALSE)
}

#' Minimise  sum(cost x) + penalty * boundary,  each species held at least `target` times.
#' Variables: x (one per cell, 0 or 1), then w (one per neighbouring pair, "both chosen").
#' The boundary is  sum(4 x) - 2 sum(w); w is rewarded, so w <= x_i and w <= x_j are enough (module B7).
solve_boundary <- function(land, target, penalty, time_limit = 300) {
  n <- nrow(land$sites); S <- land$n_species
  pairs <- grid_pairs(land$n_side); m <- nrow(pairs)
  nv <- n + m
  link <- function(side) Matrix::sparseMatrix(i = c(1:m, 1:m), j = c(pairs[, side], n + 1:m),
                                              x = c(rep(-1, m), rep(1, m)), dims = c(m, nv))
  A <- rbind(cbind(Matrix::Matrix(t(land$presence), sparse = TRUE), Matrix::Matrix(0, S, m, sparse = TRUE)),
             link(1), link(2))
  t0 <- proc.time()[["elapsed"]]
  r <- highs::highs_solve(L = c(land$sites$cost + 4 * penalty, rep(-2 * penalty, m)),
                          lower = rep(0, nv), upper = rep(1, nv), A = A,
                          lhs = c(target, rep(-Inf, 2 * m)), rhs = c(rep(Inf, S), rep(0, 2 * m)),
                          types = c(rep("I", n), rep("C", m)),
                          control = highs::highs_control(log_to_console = FALSE, mip_rel_gap = 0, time_limit = time_limit))
  span_ok(r, paste("the boundary model with penalty", penalty))
  sel <- which(r$primal_solution[1:n] > 0.5)
  list(selected = sel, cost = sum(land$sites$cost[sel]), boundary = boundary_of(sel, pairs, n),
       seconds = proc.time()[["elapsed"]] - t0, nodes = r$info$mip_node_count)
}

#' Cheapest plan meeting the targets in which every chosen cell has at least k chosen neighbours:
#'   k x_i <= sum of x_j over the neighbours j of i.
solve_neighbours <- function(land, target, k, time_limit = 300) {
  n <- nrow(land$sites); S <- land$n_species
  pairs <- grid_pairs(land$n_side)
  A_nb <- Matrix::sparseMatrix(i = c(pairs[, 1], pairs[, 2], 1:n), j = c(pairs[, 2], pairs[, 1], 1:n),
                               x = c(rep(1, 2 * nrow(pairs)), rep(-k, n)), dims = c(n, n))
  t0 <- proc.time()[["elapsed"]]
  r <- highs::highs_solve(L = land$sites$cost, lower = rep(0, n), upper = rep(1, n),
                          A = rbind(Matrix::Matrix(t(land$presence), sparse = TRUE), A_nb),
                          lhs = c(target, rep(0, n)), rhs = rep(Inf, S + n), types = rep("I", n),
                          control = highs::highs_control(log_to_console = FALSE, mip_rel_gap = 0, time_limit = time_limit))
  span_ok(r, paste("the neighbour rule with k =", k))
  sel <- which(r$primal_solution > 0.5)
  list(selected = sel, cost = sum(land$sites$cost[sel]), boundary = boundary_of(sel, pairs, n),
       seconds = proc.time()[["elapsed"]] - t0, nodes = r$info$mip_node_count)
}

#' Cheapest plan meeting the targets that is one patch. A single flow starts at one chosen "root"
#' cell and may pass only through chosen cells; every other chosen cell must keep at least one unit.
#' Variables: x (cells), r (root), f (flow on each direction of each neighbouring pair).
#'   sum(r) = 1;   r_i <= x_i;   f_ij <= (n-1) x_i  and  f_ij <= (n-1) x_j;
#'   flow in - flow out at i >= x_i - n r_i.
solve_contiguous <- function(cost, presence, target, pairs, time_limit = 600) {
  n <- length(cost); S <- ncol(presence)
  arcs <- rbind(pairs, pairs[, 2:1]); na <- nrow(arcs)
  nv <- 2 * n + na
  fx <- 2 * n + seq_len(na)                                    # column of each arc's flow
  M <- function(i, j, x, rows) Matrix::sparseMatrix(i = i, j = j, x = x, dims = c(rows, nv))
  A <- rbind(
    M(rep(1:S, each = n), rep(1:n, S), as.vector(presence), S),                         # targets
    M(rep(1, n), n + 1:n, rep(1, n), 1),                                                # one root
    M(c(1:n, 1:n), c(n + 1:n, 1:n), c(rep(1, n), rep(-1, n)), n),                       # r_i - x_i <= 0
    M(c(1:na, 1:na), c(fx, arcs[, 1]), c(rep(1, na), rep(-(n - 1), na)), na),           # f - (n-1) x_from <= 0
    M(c(1:na, 1:na), c(fx, arcs[, 2]), c(rep(1, na), rep(-(n - 1), na)), na),           # f - (n-1) x_to <= 0
    M(c(arcs[, 2], arcs[, 1], 1:n, 1:n), c(fx, fx, 1:n, n + 1:n),
      c(rep(1, na), rep(-1, na), rep(-1, n), rep(n, n)), n))                            # in - out - x + n r >= 0
  lhs <- c(target, 1, rep(-Inf, n + 2 * na), rep(0, n))
  rhs <- c(rep(Inf, S), 1, rep(0, n + 2 * na), rep(Inf, n))
  t0 <- proc.time()[["elapsed"]]
  r <- highs::highs_solve(L = c(cost, rep(0, n + na)), lower = rep(0, nv), upper = c(rep(1, 2 * n), rep(n - 1, na)),
                          A = A, lhs = lhs, rhs = rhs, types = c(rep("I", 2 * n), rep("C", na)),
                          control = highs::highs_control(log_to_console = FALSE, mip_rel_gap = 0, time_limit = time_limit))
  span_ok(r, "the contiguity model")
  sel <- which(r$primal_solution[1:n] > 0.5)
  list(selected = sel, cost = sum(cost[sel]), seconds = proc.time()[["elapsed"]] - t0, nodes = r$info$mip_node_count)
}
