# =================================================================================================
# sensitivity.R — global sensitivity analysis by hand: Sobol indices from a pick-and-freeze design
# =================================================================================================
# USAGE    source("90_support/R/sensitivity.R")
# CONTENTS sobol_design(): the two base samples A and B, and the mixed matrices AB_i
#          sobol_indices(): first-order and total indices from the model's outputs
#          ishigami(): a test function whose indices are known exactly, used to check the code
# METHOD   Inputs are drawn independently and uniformly between their limits. For input i, AB_i is
#          A with column i taken from B. With N rows and k inputs the model runs N (k + 2) times.
#          First-order index (Saltelli's estimator): mean(f(B) (f(AB_i) - f(A))) / V.
#          Total index (Jansen's estimator): mean((f(A) - f(AB_i))^2) / (2 V).
#          V is the variance of all outputs of A and B together. Outputs are first centred on their mean:
#          the indices are unchanged in theory, and the first-order estimates become far steadier when
#          the output is large and varies little, as an income does.
# RULE     As for 90_support/R/coffee.R: never change a function in place once a page uses it.
# =================================================================================================

#' Two independent uniform samples within the limits, and the k mixed matrices.
#' lower, upper: named vectors of input limits. Returns list(A, B, AB) with AB a list of matrices.
sobol_design <- function(n, lower, upper, seed = 1) {
  set.seed(seed)
  k <- length(lower)
  draw <- function() {
    u <- matrix(stats::runif(n * k), n, k)
    sweep(sweep(u, 2, upper - lower, "*"), 2, lower, "+")
  }
  A <- draw(); B <- draw()
  colnames(A) <- colnames(B) <- names(lower)
  AB <- lapply(seq_len(k), function(i) { M <- A; M[, i] <- B[, i]; M })
  names(AB) <- names(lower)
  list(A = A, B = B, AB = AB)
}

#' Sobol indices from outputs: fA and fB (length N), fAB (N by k matrix, column i for AB_i).
sobol_indices <- function(fA, fB, fAB) {
  centre <- mean(c(fA, fB))                  # centring changes no index, and steadies the estimates
  fA <- fA - centre; fB <- fB - centre; fAB <- fAB - centre
  V <- stats::var(c(fA, fB))
  if (V <= 0) stop("FAIL-FAST: the output does not vary, so there is nothing to apportion.", call. = FALSE)
  first <- colMeans(fB * (fAB - fA)) / V
  total <- colMeans((fA - fAB)^2) / (2 * V)
  data.frame(input = colnames(fAB), first = first, total = total, row.names = NULL)
}

#' The Ishigami test function and its exact indices (a = 7, b = 0.1, inputs uniform on -pi to pi).
ishigami <- function(X, a = 7, b = 0.1) sin(X[, 1]) + a * sin(X[, 2])^2 + b * X[, 3]^4 * sin(X[, 1])
ishigami_exact <- function(a = 7, b = 0.1) {
  V  <- a^2 / 8 + b * pi^4 / 5 + b^2 * pi^8 / 18 + 1 / 2
  V1 <- 0.5 * (1 + b * pi^4 / 5)^2
  V2 <- a^2 / 8
  V13 <- b^2 * pi^8 * (1 / 18 - 1 / 50)
  data.frame(input = c("x1", "x2", "x3"), first = c(V1, V2, 0) / V, total = c(V1 + V13, V2, V13) / V)
}
