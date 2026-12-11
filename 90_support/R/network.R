# =================================================================================================
# network.R — module E7's toy heat network: which pipes to build, which buildings to connect
# =================================================================================================
# USAGE    source("90_support/R/course_helpers.R"); source("90_support/R/network.R")
# CONTENTS make_town(): buildings on a grid, a heat plant in one corner, a candidate pipe between
#                       each pair of neighbouring buildings with a yearly cost, and each building's
#                       yearly revenue and heat demand if it is connected
#          network_model(): the mixed integer programme, as a sparse matrix
#          solve_network(): solve it with HiGHS (optionally forcing a building in or out, or
#                           banning pipes) and read the design back
#          network_score(): the plain scorer: profit, heat used, and whether every connected
#                           building can be reached from the plant through built pipes
# THE TOY  Revenue is earned from each connected building. Each pipe costs money each year (its
#          building cost spread over its life). Heat leaves the plant and runs along built pipes;
#          a pipe may pass a building without connecting it. The plant can supply only so much
#          heat. The objective is the network's yearly profit.
# THE FORM Each pipe can be used in one direction, and every building has at most one pipe
#          bringing heat in, so the built pipes form a tree rooted at the plant. To make the model
#          fast to solve, the supply of each building is traced separately from the plant (one
#          "commodity" per building): a building is connected only if its own supply can reach it
#          along built pipes. A single shared flow with a large constant is the textbook form; on
#          this toy it was too weak to solve in a minute (module E7 shows both).
# DATA     All invented. Network-design models of district heating, such as those compared by
#          Lambert, Ceruti and Spliethoff (2024), have the same structure with real data.
# =================================================================================================

make_town <- function(seed = 7, n_side = 6, plant_capacity = 45) {
  set.seed(seed)
  b <- expand.grid(col = seq_len(n_side), row = seq_len(n_side))
  b$id <- seq_len(nrow(b))
  b$demand  <- round(stats::runif(nrow(b), 1, 4), 1)                       # heat needed, units a year
  b$revenue <- round(b$demand * stats::runif(nrow(b), 0.8, 1.4), 2)        # $1,000 a year if connected
  plant <- 1                                                               # the plant sits at building 1
  b$demand[plant] <- 0; b$revenue[plant] <- 0
  right <- do.call(rbind, lapply(seq_len(nrow(b)), function(i) { j <- which(b$col == b$col[i] + 1 & b$row == b$row[i]); if (length(j)) c(i, j) }))
  up    <- do.call(rbind, lapply(seq_len(nrow(b)), function(i) { j <- which(b$row == b$row[i] + 1 & b$col == b$col[i]); if (length(j)) c(i, j) }))
  edges <- data.frame(from = c(right[, 1], up[, 1]), to = c(right[, 2], up[, 2]))
  edges$cost <- round(stats::runif(nrow(edges), 0.4, 1.6), 2)               # $1,000 a year for the pipe
  list(buildings = b, edges = edges, plant = plant, capacity = plant_capacity)
}

#' Variables, in order: x (each pipe in each direction, binary), z (connect each building, binary),
#' g (the supply of each building, other than the plant, on each pipe direction, between 0 and 1).
network_model <- function(town) {
  b <- town$buildings; e <- town$edges
  nb <- nrow(b); ne <- nrow(e); na <- 2 * ne
  tail <- c(rbind(e$from, e$to)); head <- c(rbind(e$to, e$from))      # arc 2k-1 runs from -> to, arc 2k back
  users <- setdiff(seq_len(nb), town$plant); nc <- length(users)
  xi <- function(a) a; zi <- function(i) na + i; gi <- function(c, a) na + nb + (c - 1) * na + a
  nv <- na + nb + nc * na
  ii <- integer(0); jj <- integer(0); vv <- numeric(0); lhs <- numeric(0); rhs <- numeric(0); r <- 0L
  put <- function(cols, vals, lo, hi) {
    r <<- r + 1L; ii <<- c(ii, rep(r, length(cols))); jj <<- c(jj, cols); vv <<- c(vv, vals)
    lhs <<- c(lhs, lo); rhs <<- c(rhs, hi)
  }
  for (k in seq_len(ne)) put(xi(c(2 * k - 1, 2 * k)), c(1, 1), -Inf, 1)            # a pipe runs one way
  for (i in users) {
    into <- which(head == i)
    put(xi(into), rep(1, length(into)), -Inf, 1)                                    # at most one pipe brings heat in
    put(c(zi(i), xi(into)), c(1, rep(-1, length(into))), -Inf, 0)                   # connected only if one does
  }
  for (c in seq_len(nc)) {                                                          # building c's supply ...
    j <- users[c]
    for (i in users) {                                                              # ... is conserved on its way
      into <- which(head == i); out <- which(tail == i)
      cols <- c(gi(c, into), gi(c, out)); vals <- c(rep(1, length(into)), rep(-1, length(out)))
      if (i == j) { cols <- c(cols, zi(j)); vals <- c(vals, -1) }                   # and arrives if j is connected
      put(cols, vals, 0, 0)
    }
    for (a in seq_len(na)) put(c(gi(c, a), xi(a)), c(1, -1), -Inf, 0)              # only along built pipes
  }
  put(zi(users), b$demand[users], -Inf, town$capacity)                              # the plant's capacity
  A <- Matrix::sparseMatrix(i = ii, j = jj, x = vv, dims = c(r, nv))
  obj <- numeric(nv); obj[zi(seq_len(nb))] <- b$revenue
  obj[xi(seq_len(na))] <- -rep(e$cost, each = 2)
  upper <- c(rep(1, na), rep(1, nb), rep(1, nc * na))
  upper[zi(town$plant)] <- 0; upper[xi(which(head == town$plant))] <- 0            # nothing flows into the plant
  list(obj = obj, A = A, lhs = lhs, rhs = rhs, upper = upper,
       types = c(rep("I", na + nb), rep("C", nc * na)), ne = ne, nb = nb, na = na, xi = xi, zi = zi)
}

#' The textbook form, kept for comparison (90_support/R/benchmarks/e7_forms.R): one shared flow of
#' heat, which may run on a pipe only if the pipe is built, with the plant's capacity as the large
#' constant.
#' Variables: y (build each pipe), f (heat on each pipe in each direction), z (connect each building).
network_model_single <- function(town) {
  b <- town$buildings; e <- town$edges; nb <- nrow(b); ne <- nrow(e)
  yi <- function(k) k; fi <- function(k, dir) ne + (k - 1) * 2 + dir; zi <- function(i) 3 * ne + i
  nv <- 3 * ne + nb; big <- town$capacity
  rows <- list(); lhs <- c(); rhs <- c()
  add <- function(v, lo, hi) { rows[[length(rows) + 1]] <<- v; lhs <<- c(lhs, lo); rhs <<- c(rhs, hi) }
  for (k in seq_len(ne)) for (dir in 1:2) { v <- numeric(nv); v[fi(k, dir)] <- 1; v[yi(k)] <- -big; add(v, -Inf, 0) }
  for (i in seq_len(nb)) {                                      # heat in minus heat out at each building
    v <- numeric(nv); out1 <- which(e$from == i); in1 <- which(e$to == i)
    v[fi(out1, 1)] <- v[fi(out1, 1)] - 1; v[fi(in1, 1)] <- v[fi(in1, 1)] + 1
    v[fi(out1, 2)] <- v[fi(out1, 2)] + 1; v[fi(in1, 2)] <- v[fi(in1, 2)] - 1
    if (i == town$plant) add(v, -town$capacity, 0) else { v[zi(i)] <- -b$demand[i]; add(v, 0, 0) }
  }
  obj <- numeric(nv); obj[yi(seq_len(ne))] <- -e$cost; obj[zi(seq_len(nb))] <- b$revenue
  upper <- c(rep(1, ne), rep(big, 2 * ne), rep(1, nb)); upper[zi(town$plant)] <- 0
  list(obj = obj, A = do.call(rbind, rows), lhs = lhs, rhs = rhs, upper = upper,
       types = c(rep("I", ne), rep("C", 2 * ne), rep("I", nb)))
}

#' Solve the toy. `force` is a named list of building ids fixed to 0 (left out) or 1 (connected);
#' `ban` is a vector of pipes (rows of town$edges) that may not be built.
solve_network <- function(town, force = NULL, ban = NULL, time_limit = 60) {
  m <- network_model(town)
  lower <- rep(0, length(m$obj)); upper <- m$upper
  for (i in names(force)) { k <- m$zi(as.integer(i)); lower[k] <- force[[i]]; upper[k] <- force[[i]] }
  for (k in ban) upper[m$xi(c(2 * k - 1, 2 * k))] <- 0
  r <- solve_model(m$obj, m$A, m$lhs, m$rhs, maximum = TRUE, types = m$types, lower = lower, upper = upper,
                   rel_gap = 0, time_limit = time_limit)
  if (r$status != "Optimal") return(list(status = r$status))
  x <- r$x[m$xi(seq_len(m$na))] > 0.5
  list(status = r$status, value = r$value, seconds = r$seconds,
       pipes = x[seq(1, m$na, 2)] | x[seq(2, m$na, 2)], connected = r$x[m$zi(seq_len(m$nb))] > 0.5)
}

#' Plain scorer: profit, heat used, and whether every connected building can be reached.
network_score <- function(town, pipes, connected) {
  stopifnot(is.logical(pipes), is.logical(connected))
  e <- town$edges[pipes, , drop = FALSE]
  reach <- town$plant; frontier <- town$plant
  while (length(frontier)) {
    nxt <- setdiff(unique(c(e$to[e$from %in% frontier], e$from[e$to %in% frontier])), reach)
    reach <- c(reach, nxt); frontier <- nxt
  }
  heat <- sum(town$buildings$demand[connected])
  list(profit = sum(town$buildings$revenue[connected]) - sum(town$edges$cost[pipes]),
       reachable = all(which(connected) %in% reach), heat = heat, within_capacity = heat <= town$capacity + 1e-9)
}
