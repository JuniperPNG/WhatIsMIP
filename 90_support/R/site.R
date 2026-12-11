# =================================================================================================
# site.R — one restoration site, decided year by year: the shared code of theory modules B14 to B16
# =================================================================================================
# AIM      Teach Markov decision processes (B14), POMDPs (B15) and reinforcement learning (B16) on
#          one small problem written out in full, so that every method can be checked against
#          another: value iteration against policy iteration and both linear programmes, alpha
#          vectors against a fine grid, a learner against the exact answer
# CONTEXT  Invented numbers. Each year the site is degraded (D), a young planting (Y) or an
#          established canopy (E). The 0.6 chance that a planting takes is lab D10's borrowed figure
# WORKFLOW 1. the site
#          2. solving it with known chances: value iteration, policy evaluation and iteration, the
#             two linear programmes, and a budget
#          3. the hidden site: beliefs, Bayes' rule, alpha vectors, and a fine-grid check
#          4. simulating and learning: Q-learning and SARSA
# INPUTS   none (all numbers are set in site_problem() and hidden_site())
# OUTPUTS  functions only; 90_support/data/sim/site_reference.json is written by
#          90_support/R/simulations/b14_b16_site.R
# USAGE    source("90_support/R/course_helpers.R"); source("90_support/R/site.R")
#          tests: Rscript 90_support/tests/test_site.R
# READING  Values are habitat points, discounted by 0.95 a year. Costs count as points one for one
#          (lambda = 1) unless a budget separates money from benefit (section 2)
# =================================================================================================

# ---- 1. the site ---------------------------------------------------------------------------------

#' The site: states, the actions allowed in each, the chance of each next state, benefits, costs
#' and the discount factor. Rows of P are "from", columns "to". Rows for actions a state does not
#' allow copy the "wait" row, so that every matrix is complete
site_problem <- function() {
  S <- c("D", "Y", "E")
  rows <- function(d, y, e) { m <- rbind(d, y, e); dimnames(m) <- list(S, S); m }
  WAIT_D <- c(0.95, 0.05, 0); WAIT_Y <- c(0.40, 0.40, 0.20); WAIT_E <- c(0.02, 0, 0.98)
  list(
    states  = S,
    actions = list(D = c("wait", "plant"), Y = c("wait", "maintain"), E = "wait"),
    P = list(
      wait     = rows(WAIT_D, WAIT_Y, WAIT_E),
      plant    = rows(c(0.40, 0.60, 0), WAIT_Y, WAIT_E),          # a planting takes with chance 0.6
      maintain = rows(WAIT_D, c(0.10, 0.55, 0.35), WAIT_E)        # weeding and guarding young trees
    ),
    benefit = c(D = 0, Y = 0.5, E = 3),
    cost    = c(wait = 0, plant = 3, maintain = 1),
    gamma   = 0.95
  )
}

#' This year's reward for action a in state s: the habitat points of s minus lambda times the cost
site_reward <- function(prob, s, a, lambda = 1) prob$benefit[[s]] - lambda * prob$cost[[a]]

# ---- 2. solving the site with known chances --------------------------------------------------------

#' One Bellman backup: for each state, the value of each allowed action given next year's values V
bellman_backup <- function(prob, V, lambda = 1) {
  stats::setNames(lapply(prob$states, function(s) {
    vapply(prob$actions[[s]], function(a) site_reward(prob, s, a, lambda) + prob$gamma * sum(prob$P[[a]][s, ] * V),
           numeric(1))
  }), prob$states)
}

#' Value iteration from V = 0 until no value moves by more than tol. With keep = TRUE, history holds
#' V after each sweep (row k is V_k). Ties go to the first allowed action
value_iteration <- function(prob, lambda = 1, tol = 1e-10, max_iter = 10000, keep = FALSE) {
  V <- stats::setNames(rep(0, length(prob$states)), prob$states)
  history <- NULL
  for (k in seq_len(max_iter)) {
    Q <- bellman_backup(prob, V, lambda)
    V_new <- vapply(Q, max, numeric(1))
    if (keep) history <- rbind(history, V_new)
    moved <- max(abs(V_new - V))
    V <- V_new
    if (moved < tol) break
  }
  if (moved >= tol) stop("FAIL-FAST: value iteration did not converge in ", max_iter, " sweeps.", call. = FALSE)
  if (keep) rownames(history) <- NULL
  policy <- vapply(Q, function(q) names(q)[which.max(q)], character(1))
  list(V = V, policy = policy, Q = Q, iterations = k, history = history)
}

#' The values of a fixed policy, from the linear equations V = r + gamma P V. The policy is a named
#' action per state, or a states-by-actions matrix of chances (a policy that mixes)
policy_evaluation <- function(prob, policy, lambda = 1) {
  S <- prob$states
  if (is.character(policy)) {
    mix <- matrix(0, length(S), length(prob$cost), dimnames = list(S, names(prob$cost)))
    for (s in S) mix[s, policy[[s]]] <- 1
  } else mix <- policy
  P_pi <- t(vapply(S, function(s) Reduce(`+`, lapply(colnames(mix), function(a) mix[s, a] * prob$P[[a]][s, ])), numeric(length(S))))
  r_pi <- vapply(S, function(s) sum(vapply(colnames(mix), function(a) if (mix[s, a] > 0) mix[s, a] * site_reward(prob, s, a, lambda) else 0,
                                           numeric(1))), numeric(1))
  stats::setNames(as.numeric(solve(diag(length(S)) - prob$gamma * P_pi, r_pi)), S)
}

#' Policy iteration: evaluate, improve, repeat until the policy stops changing. Starts from the
#' first allowed action everywhere; an action is replaced only by a strictly better one
policy_iteration <- function(prob, lambda = 1, max_iter = 100) {
  policy <- vapply(prob$actions, function(a) a[1], character(1))
  policies <- list(policy)
  for (k in seq_len(max_iter)) {
    V <- policy_evaluation(prob, policy, lambda)
    Q <- bellman_backup(prob, V, lambda)
    better <- vapply(prob$states, function(s) {
      q <- Q[[s]]
      if (max(q) > q[[policy[[s]]]] + 1e-12) names(q)[which.max(q)] else policy[[s]]
    }, character(1))
    if (identical(better, policy)) break
    policy <- better
    policies[[length(policies) + 1]] <- policy
  }
  list(V = V, policy = policy, iterations = k, policies = policies)
}

#' The primal linear programme: the smallest values that satisfy every Bellman inequality
#' V(s) >= r(s, a) + gamma sum P V for each allowed pair. Its solution is the optimal V
mdp_lp_values <- function(prob, lambda = 1) {
  S <- prob$states
  pairs <- site_pairs(prob)
  A <- t(vapply(seq_len(nrow(pairs)), function(j) {
    row <- -prob$gamma * prob$P[[pairs$a[j]]][pairs$s[j], ]
    row[pairs$s[j]] <- row[pairs$s[j]] + 1
    row
  }, numeric(length(S))))
  r_sa <- mapply(function(s, a) site_reward(prob, s, a, lambda), pairs$s, pairs$a)
  res <- highs::highs_solve(L = rep(1, length(S)), lower = rep(-Inf, length(S)), upper = rep(Inf, length(S)),
                            A = A, lhs = r_sa, rhs = rep(Inf, length(r_sa)), maximum = FALSE,
                            control = highs::highs_control(log_to_console = FALSE))
  if (res$status_message != "Optimal") stop("FAIL-FAST: the primal LP ended '", res$status_message, "'.", call. = FALSE)
  stats::setNames(res$primal_solution, S)
}

#' Every allowed (state, action) pair, one row each
site_pairs <- function(prob) {
  do.call(rbind, lapply(prob$states, function(s) data.frame(s = s, a = prob$actions[[s]], stringsAsFactors = FALSE)))
}

#' The dual linear programme: x(s, a) is the discounted number of years spent in state s doing a
#' (an occupation measure). Flow: for each state, what is spent there minus gamma times what flows
#' in equals the start. Without a budget it maximises reward and its value is V(start); with one it
#' maximises benefit subject to discounted spending <= budget, and budget_price is the extra
#' benefit one more unit of budget buys (the budget row's dual)
mdp_lp <- function(prob, budget = NULL, start = c(D = 1, Y = 0, E = 0), lambda = 1) {
  S <- prob$states
  pairs <- site_pairs(prob)
  n <- nrow(pairs)
  A <- matrix(0, length(S), n, dimnames = list(S, NULL))
  for (j in seq_len(n)) {
    A[pairs$s[j], j] <- A[pairs$s[j], j] + 1
    A[, j] <- A[, j] - prob$gamma * prob$P[[pairs$a[j]]][pairs$s[j], ]
  }
  lhs <- rhs <- as.numeric(start[S])
  if (is.null(budget)) {
    obj <- mapply(function(s, a) site_reward(prob, s, a, lambda), pairs$s, pairs$a)
  } else {
    obj <- prob$benefit[pairs$s]
    A <- rbind(A, budget = prob$cost[pairs$a])
    lhs <- c(lhs, -Inf); rhs <- c(rhs, budget)
  }
  res <- highs::highs_solve(L = as.numeric(obj), lower = rep(0, n), upper = rep(Inf, n), A = A, lhs = lhs, rhs = rhs,
                            maximum = TRUE, control = highs::highs_control(log_to_console = FALSE))
  if (res$status_message != "Optimal") stop("FAIL-FAST: the dual LP ended '", res$status_message, "'.", call. = FALSE)
  x <- res$primal_solution
  pairs$x <- x
  pairs$share <- stats::ave(x, pairs$s, FUN = function(v) if (sum(v) > 0) v / sum(v) else v)
  duals <- res$solver_msg$row_dual
  list(value = res$objective_value, occupation = pairs,
       spending = sum(prob$cost[pairs$a] * x), benefit = sum(prob$benefit[pairs$s] * x),
       budget_price = if (is.null(budget)) NA_real_ else abs(duals[length(duals)]),
       status = res$status_message)
}

# ---- 3. the hidden site --------------------------------------------------------------------------

#' The site when nobody can tell living seedlings (Y) from a dead planting (D) without a survey; the
#' canopy (E) is always seen. Actions while there is no canopy: wait, maintain, replant (replanting
#' live seedlings wastes the money and the site moves as if left), survey (otherwise a year left
#' alone). T[[a]] gives next year's chances from D and Y
hidden_site <- function(prob = site_problem(), survey_cost = 0.3, detect = 0.8) {
  W <- prob$P$wait[c("D", "Y"), ]
  T <- list(
    wait     = W,
    maintain = prob$P$maintain[c("D", "Y"), ],
    replant  = rbind(D = prob$P$plant["D", ], Y = prob$P$wait["Y", ]),
    survey   = W
  )
  list(prob = prob, T = T, actions = names(T),
       cost = c(wait = 0, maintain = prob$cost[["maintain"]], replant = prob$cost[["plant"]], survey = survey_cost),
       detect = detect)
}

#' The chance of an observation given next year's hidden state (D, Y); a survey reports "found" or
#' "not found", every other action "none"
observation_chance <- function(hp, action, observation) {
  allowed <- if (action == "survey") c("found", "not found") else "none"
  if (!(observation %in% allowed)) {
    stop("FAIL-FAST: action '", action, "' gives no '", observation, "' observation.", call. = FALSE)
  }
  switch(observation, none = c(D = 1, Y = 1), found = c(D = 0, Y = hp$detect), "not found" = c(D = 1, Y = 1 - hp$detect))
}

#' Bayes' rule: the chance the seedlings are alive next year, given belief p now, the action, no
#' canopy, and the observation
belief_update <- function(hp, p, action, observation) {
  nxt <- as.numeric(c(1 - p, p) %*% hp$T[[action]])          # chances of D, Y, E next year
  joint <- nxt[1:2] * observation_chance(hp, action, observation)
  if (sum(joint) <= 0) stop("FAIL-FAST: that observation cannot happen from this belief.", call. = FALSE)
  unname(joint[2] / sum(joint))
}

#' The upper envelope of lines aD + (aY - aD) p on [0, 1]: which lines are on top, and where.
#' Walks from p = 0, each time to the line that overtakes the current one first (ties: steeper)
upper_envelope <- function(aD, aY) {
  slope <- aY - aD
  i <- order(-aD, -slope)[1]
  keep <- i; from <- 0
  repeat {
    cand <- which(slope > slope[i] + 1e-12)
    if (!length(cand)) break
    cross <- (aD[i] - aD[cand]) / (slope[cand] - slope[i])
    ahead <- cross >= from[length(from)] - 1e-12 & cross < 1 - 1e-12
    if (!any(ahead)) break
    cand <- cand[ahead]; cross <- cross[ahead]
    first <- which(cross <= min(cross) + 1e-12)
    j <- cand[first][which.max(slope[cand[first]])]
    keep <- c(keep, j); from <- c(from, max(0, min(cross)))
    i <- j
  }
  data.frame(line = keep, from = from, to = c(from[-1], 1))
}

#' Exact value iteration over beliefs with alpha vectors. Each vector is a line (aD, aY) over the
#' belief p; the value is the upper envelope of the lines. A sweep backs up every action: "found"
#' sends the belief to 1, so it takes the vector best at p = 1; "none" and "not found" take each
#' current vector in turn. The canopy's value VE is updated in the same sweep, because a lost
#' canopy is seen and restarts the site at p = 0
pomdp_alpha <- function(hp, tol = 1e-9, max_iter = 5000) {
  g <- hp$prob$gamma
  b <- hp$prob$benefit
  CHECK_P <- seq(0, 1, by = 0.01)
  value_at <- function(A, p) apply(outer(1 - p, A[, 1]) + outer(p, A[, 2]), 1, max)
  A <- matrix(0, 1, 2); act <- "wait"; VE <- 0
  old <- value_at(A, CHECK_P)
  for (it in seq_len(max_iter)) {
    best_found <- max(A[, 2])
    newA <- NULL; newAct <- character(0)
    for (a in hp$actions) {
      Tm <- hp$T[[a]]
      r <- b[c("D", "Y")] - hp$cost[[a]]
      for (j in seq_len(nrow(A))) {
        comp <- vapply(1:2, function(s) {
          cont <- Tm[s, "E"] * VE
          if (a == "survey") {
            cont <- cont + Tm[s, "Y"] * hp$detect * best_found + Tm[s, "D"] * A[j, 1] + Tm[s, "Y"] * (1 - hp$detect) * A[j, 2]
          } else {
            cont <- cont + Tm[s, "D"] * A[j, 1] + Tm[s, "Y"] * A[j, 2]
          }
          r[[s]] + g * cont
        }, numeric(1))
        newA <- rbind(newA, comp); newAct <- c(newAct, a)
      }
    }
    env <- upper_envelope(newA[, 1], newA[, 2])
    A <- newA[env$line, , drop = FALSE]; act <- newAct[env$line]
    VE_new <- b[["E"]] + g * (0.98 * VE + 0.02 * max(A[, 1]))
    now <- value_at(A, CHECK_P)
    done <- max(abs(now - old)) < tol && abs(VE_new - VE) < tol
    old <- now; VE <- VE_new
    if (done) break
  }
  if (!done) stop("FAIL-FAST: the alpha vectors did not converge in ", max_iter, " sweeps.", call. = FALSE)
  env <- upper_envelope(A[, 1], A[, 2])
  alphas <- data.frame(action = act[env$line], aD = A[env$line, 1], aY = A[env$line, 2], from = env$from, to = env$to)
  runs <- rle(alphas$action)
  last <- cumsum(runs$lengths); first <- c(1, utils::head(last, -1) + 1)
  regions <- data.frame(action = runs$values, from = alphas$from[first], to = alphas$to[last])
  keepA <- as.matrix(alphas[, c("aD", "aY")])
  list(alphas = alphas, VE = VE, iterations = it, regions = regions, value = function(p) value_at(keepA, p))
}

#' The same problem solved on a fine grid of beliefs with linear interpolation: slower and only
#' approximately right, which makes it an independent check on pomdp_alpha()
pomdp_grid <- function(hp, step = 0.001, tol = 1e-9, max_iter = 5000) {
  g <- hp$prob$gamma
  b <- hp$prob$benefit
  p <- seq(0, 1, by = step)
  V <- rep(0, length(p)); VE <- 0
  parts <- lapply(hp$actions, function(a) {
    nxt <- cbind(1 - p, p) %*% hp$T[[a]]                       # rows: beliefs; columns D, Y, E
    obs <- if (a == "survey") c("found", "not found") else "none"
    list(a = a, reward = (1 - p) * b[["D"]] + p * b[["Y"]] - hp$cost[[a]], E = nxt[, 3],
         branches = lapply(obs, function(o) {
           oc <- observation_chance(hp, a, o)
           jd <- nxt[, 1] * oc[["D"]]; jy <- nxt[, 2] * oc[["Y"]]
           list(chance = jd + jy, post = ifelse(jd + jy > 0, jy / (jd + jy), 0))
         }))
  })
  for (it in seq_len(max_iter)) {
    q <- vapply(parts, function(pa) {
      cont <- pa$E * VE
      for (br in pa$branches) cont <- cont + br$chance * stats::approx(p, V, xout = br$post)$y
      pa$reward + g * cont
    }, numeric(length(p)))
    V_new <- apply(q, 1, max)
    VE_new <- b[["E"]] + g * (0.98 * VE + 0.02 * V_new[1])
    done <- max(abs(V_new - V)) < tol && abs(VE_new - VE) < tol
    V <- V_new; VE <- VE_new
    if (done) break
  }
  list(p = p, V = V, action = hp$actions[apply(q, 1, which.max)], VE = VE, iterations = it)
}

# ---- 4. simulating and learning ------------------------------------------------------------------

#' One future of the site from D, with choose(state) giving each year's action
simulate_site <- function(prob, choose, years = 60, seed = 1) {
  set.seed(seed)
  s <- "D"
  out <- data.frame(year = seq_len(years), state = NA_character_, action = NA_character_, reward = NA_real_)
  for (y in seq_len(years)) {
    a <- choose(s)
    out$state[y] <- s; out$action[y] <- a; out$reward[y] <- site_reward(prob, s, a)
    s <- prob$states[sum(stats::runif(1) > cumsum(prob$P[[a]][s, ])) + 1]
  }
  out
}

#' Tabular learning on the site's simulator. Each episode starts in D and runs `years` years. The
#' behaviour is epsilon-greedy (epsilon a number or a function of the episode); each pair's step size
#' is 1 / visits^step_power. Q-learning moves towards r + gamma max Q(next); SARSA towards
#' r + gamma Q(next, the action it will actually take). At each checkpoint the greedy policy's exact
#' value from D is recorded
learn_site <- function(prob, episodes, method = c("q", "sarsa"), epsilon = 0.1, step_power = 0.6, years = 60,
                       seed = 1, checkpoints = NULL) {
  method <- match.arg(method)
  set.seed(seed)
  S <- prob$states
  acts <- names(prob$cost)
  Q <- matrix(NA_real_, length(S), length(acts), dimnames = list(S, acts))
  for (s in S) Q[s, prob$actions[[s]]] <- 0
  N <- Q
  eps <- if (is.function(epsilon)) epsilon else function(e) epsilon
  greedy <- function(s) { a <- prob$actions[[s]]; a[which.max(Q[s, a])] }
  pick <- function(s, e) {
    a <- prob$actions[[s]]
    if (length(a) > 1 && stats::runif(1) < e) a[sample.int(length(a), 1)] else greedy(s)
  }
  cum <- lapply(prob$P, function(m) t(apply(m, 1, cumsum)))
  if (is.null(checkpoints)) checkpoints <- episodes
  curve <- NULL
  for (ep in seq_len(episodes)) {
    e <- eps(ep); s <- "D"; a <- pick(s, e)
    for (t in seq_len(years)) {
      r <- site_reward(prob, s, a)
      s2 <- S[sum(stats::runif(1) > cum[[a]][s, ]) + 1]
      a2 <- pick(s2, e)
      nextv <- if (method == "q") max(Q[s2, prob$actions[[s2]]]) else Q[s2, a2]
      N[s, a] <- N[s, a] + 1
      Q[s, a] <- Q[s, a] + (r + prob$gamma * nextv - Q[s, a]) / N[s, a]^step_power
      s <- s2; a <- a2
    }
    if (ep %in% checkpoints) {
      pol <- vapply(S, greedy, character(1))
      curve <- rbind(curve, data.frame(episodes = ep, value_D = policy_evaluation(prob, pol)[["D"]]))
    }
  }
  list(Q = Q, policy = vapply(S, greedy, character(1)), curve = curve, visits = N)
}
