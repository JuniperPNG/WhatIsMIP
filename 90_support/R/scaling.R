# =================================================================================================
# scaling.R — lab D3's coffee model built sparsely, and a coarser landscape for when it is too big
# =================================================================================================
# USAGE    source("90_support/R/course_helpers.R"); source("90_support/R/coffee.R");
#          source("90_support/R/scaling.R")
# CONTENTS coffee_model_sparse(): the same model as coffee_model(), built from (row, column, value)
#          triplets into a sparse matrix, so memory grows with the non-zeros, not rows x columns
#          aggregate_land(): merge blocks of f x f plots into one planning unit
#          disaggregate_plan(): give every fine plot the action of its block
# RULE     As for 90_support/R/coffee.R: never change a function in place once a page uses it.
# =================================================================================================

#' The coffee model of 90_support/R/coffee.R, built as a sparse matrix. Same variables, rows and
#' numbers.
coffee_model_sparse <- function(land, budget, rules = coffee_rules) {
  n  <- nrow(land); na <- length(coffee_actions)
  cp <- which(land$now == "coffee"); nc <- length(cp)
  xi <- function(p, a) (p - 1) * na + match(a, coffee_actions)
  si <- function(k) n * na + k
  nv <- n * na + nc
  base <- land$value * (1 - land$damage)
  obj <- numeric(nv)
  obj[xi(cp, "keep")]  <- base[cp]
  obj[xi(cp, "shade")] <- base[cp] - rules$shade_loss * land$value[cp]
  obj[si(seq_len(nc))] <- land$value[cp] * land$damage[cp]
  # neighbours within reach, found without a full distance table: compare plots on nearby rows only
  reach <- ceiling(rules$radius)
  pairs <- do.call(rbind, lapply(cp, function(p) {
    q <- which(abs(land$col - land$col[p]) <= reach & abs(land$row - land$row[p]) <= reach)
    d <- sqrt((land$col[q] - land$col[p])^2 + (land$row[q] - land$row[p])^2)
    keep <- d <= rules$radius
    if (!any(keep)) return(NULL)
    cbind(p = p, q = q[keep], k = rules$e0 * exp(-d[keep] / rules$phi))
  }))
  ii <- c(); jj <- c(); xx <- c(); row <- 0
  # one action per plot
  ii <- c(ii, rep(seq_len(n), each = na)); jj <- c(jj, xi(rep(seq_len(n), each = na), rep(coffee_actions, n))); xx <- c(xx, rep(1, n * na))
  row <- n
  # for each coffee plot: s_p - sum_q K_pq (h x_shade + x_forest) <= 0, then s_p - cap (x_keep + x_shade) <= 0
  kernel_rows <- row + 2 * seq_len(nc) - 1; cap_rows <- row + 2 * seq_len(nc)      # interleaved, as coffee_model() adds them
  k_of <- match(pairs[, "p"], cp)
  ii <- c(ii, kernel_rows, kernel_rows[k_of], kernel_rows[k_of])
  jj <- c(jj, si(seq_len(nc)), xi(pairs[, "q"], "shade"), xi(pairs[, "q"], "forest"))
  xx <- c(xx, rep(1, nc), -rules$shade_habitat * pairs[, "k"], -pairs[, "k"])
  ii <- c(ii, cap_rows, cap_rows, cap_rows)
  jj <- c(jj, si(seq_len(nc)), xi(cp, "keep"), xi(cp, "shade"))
  xx <- c(xx, rep(1, nc), rep(-rules$cap, nc), rep(-rules$cap, nc))
  row <- row + 2 * nc
  # budget
  budget_row <- row + 1
  ii <- c(ii, rep(budget_row, nc + n)); jj <- c(jj, xi(cp, "shade"), xi(seq_len(n), "forest")); xx <- c(xx, land$cost_shade[cp], land$cost_forest)
  A <- Matrix::sparseMatrix(i = ii, j = jj, x = xx, dims = c(budget_row, nv))
  lhs <- c(rep(1, n), rep(-Inf, 2 * nc), -Inf); rhs <- c(rep(1, n), rep(0, 2 * nc), budget)
  upper <- rep(1, nv)
  upper[xi(which(land$now != "coffee"), "shade")] <- 0
  upper[si(seq_len(nc))] <- rules$cap
  list(obj = obj, A = A, lhs = lhs, rhs = rhs, upper = upper,
       types = c(rep("I", n * na), rep("C", nc)), n = n, coffee = cp, xi = xi, si = si)
}

#' Merge blocks of f x f plots into one unit: coffee if most of the block is coffee; values and
#' costs added up; damage averaged over the block's coffee, weighted by value.
aggregate_land <- function(land, f = 2) {
  bc <- ceiling(land$col / f); br <- ceiling(land$row / f)
  key <- paste(bc, br)
  blocks <- unique(data.frame(col = bc, row = br, key = key))
  blocks <- blocks[order(blocks$row, blocks$col), ]
  rows <- lapply(blocks$key, function(k) {
    s <- land[key == k, ]
    coffee <- s$now == "coffee"
    v <- sum(s$value)
    data.frame(now = if (mean(coffee) > 0.5) "coffee" else "open", value = v,
               damage = if (v > 0) sum(s$value * s$damage) / v else 0,
               cost_shade = if (any(coffee)) sum(s$cost_shade[coffee]) else NA, cost_forest = sum(s$cost_forest))
  })
  out <- cbind(blocks[, c("col", "row")], do.call(rbind, rows))
  out$value[out$now == "open"] <- 0; out$damage[out$now == "open"] <- 0; out$cost_shade[out$now == "open"] <- NA
  out$id <- seq_len(nrow(out))
  out[, c("col", "row", "id", "now", "value", "damage", "cost_shade", "cost_forest")]
}

#' Give every fine plot its block's action; a shaded block shades only its coffee plots.
disaggregate_plan <- function(land, coarse, plan, f = 2) {
  key <- paste(ceiling(land$col / f), ceiling(land$row / f))
  ckey <- paste(coarse$col, coarse$row)
  a <- plan[match(key, ckey)]
  ifelse(a == "shade" & land$now != "coffee", "keep", a)
}
