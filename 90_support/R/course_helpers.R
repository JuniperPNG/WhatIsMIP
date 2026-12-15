# =================================================================================================
# course_helpers.R — functions shared by every page of the course
# =================================================================================================
# USAGE    First chunk of a page:   source("90_support/R/course_helpers.R"); course_setup()
#          (chunks run from the site root because _quarto.yml sets `execute-dir: project`)
# CONTENTS 1. page set-up and plotting theme
#          2. the tiny two-variable instances shared with the interactive figures
#          3. a general wrapper around HiGHS for yes/no models
#          4. a synthetic toy landscape and three ways to choose sites on it
# SOLVER   HiGHS only (open source), so anyone can re-run every number on the site.
# =================================================================================================

suppressPackageStartupMessages({
  library(highs)
  library(yaml)
  library(jsonlite)
  library(ggplot2)
})

# ==== 1. page set-up and plotting theme ==========================================================

course_cols <- list(
  paper = "#f6f7f4", surface = "#fcfcfb", ink = "#17231d", ink2 = "#4b554f", muted = "#68716b",
  rule = "#dfe3dc", axis = "#c3c7c0", forest = "#1f6b4a",
  # figure colours, all from viridis, each with one fixed meaning on every page:
  region = "#22a884",   # what is allowed (feasible region, relaxation)
  goal   = "#414487",   # what we want (objective, fractional optimum)
  whole  = "#bddf26"    # whole-number plans; light, so always drawn with a dark outline
)

# Sequential viridis for "how much", reversed so that light = little and dark = a lot
course_seq <- rev(viridisLite::viridis(9))
# Three lines on one chart: viridis at 0, 0.6 and 0.9 (dark to light)
course_lines <- c("#440154", "#22a884", "#bddf26")

#' The typeface for charts: the same order of preference as the web pages
#' (90_support/assets/scss/course.scss). Aptos is used only where it is installed; a chart keeps the
#' font it was drawn with, so after installing Aptos re-draw the charts with
#' `Rscript 90_support/tools/render.R --fresh`.
course_font <- function() {
  if (!requireNamespace("systemfonts", quietly = TRUE)) return("sans")
  installed <- unique(systemfonts::system_fonts()$family)
  wanted <- c("Aptos", "Segoe UI")
  found <- wanted[wanted %in% installed]
  if (length(found) > 0) found[1] else "sans"
}

course_theme <- function(base_size = 12) {
  ggplot2::theme_minimal(base_size = base_size, base_family = course_font()) +
    ggplot2::theme(
      plot.background    = ggplot2::element_rect(fill = course_cols$surface, colour = NA),
      panel.background   = ggplot2::element_rect(fill = course_cols$surface, colour = NA),
      panel.grid.major   = ggplot2::element_line(colour = course_cols$rule, linewidth = 0.3),
      panel.grid.minor   = ggplot2::element_blank(),
      axis.line          = ggplot2::element_line(colour = course_cols$axis, linewidth = 0.3),
      axis.ticks         = ggplot2::element_blank(),
      axis.text          = ggplot2::element_text(colour = course_cols$muted),
      axis.title         = ggplot2::element_text(colour = course_cols$ink2),
      plot.title         = ggplot2::element_text(colour = course_cols$ink, face = "bold", size = base_size + 2),
      plot.subtitle      = ggplot2::element_text(colour = course_cols$ink2),
      plot.caption       = ggplot2::element_text(colour = course_cols$muted, hjust = 0),
      plot.title.position = "plot",
      plot.caption.position = "plot",
      strip.text         = ggplot2::element_text(colour = course_cols$ink, face = "plain", hjust = 0,
                                                 size = base_size),
      legend.position    = "top",
      legend.justification = "left",
      legend.title       = ggplot2::element_text(colour = course_cols$ink2),
      legend.text        = ggplot2::element_text(colour = course_cols$ink2),
      plot.margin        = ggplot2::margin(10, 14, 8, 10)
    )
}

#' Call once at the top of every page.
course_setup <- function() {
  use_ragg <- requireNamespace("ragg", quietly = TRUE)
  # The image itself gets the chart ground. Without this, a map drawn with equal axes leaves white
  # bands beside it, which show as soon as the page is not white.
  ground <- if (use_ragg) list(background = course_cols$surface) else list(bg = course_cols$surface)
  knitr::opts_chunk$set(
    dev = if (use_ragg) "ragg_png" else "png", dev.args = ground,
    dpi = 144, fig.retina = 2, fig.width = 7.2, fig.height = 4.2,
    comment = "#>", collapse = TRUE, echo = TRUE
  )
  ggplot2::theme_set(course_theme())
  options(digits = 6, scipen = 20, width = 96)
  invisible(TRUE)
}

#' Hand a list to an interactive figure: writes a JSON block the figure finds through `data-source`.
embed_json <- function(x, id) {
  cat(sprintf('<script type="application/json" id="%s">%s</script>\n', id,
              jsonlite::toJSON(x, auto_unbox = TRUE, digits = NA, null = "null")))
}

#' Raw HTML that reaches the page exactly as written: Pandoc does not read it as Markdown. Use in a
#' chunk with `results: asis`.
raw_html <- function(...) {
  cat("\n```{=html}\n", ..., "\n```\n\n", sep = "")
}

#' The parts of one of the learner's standalone sheets (modules C15 and C16), as written by
#' 90_support/tools/sheet_to_course.py. A page re-reads them only when its R runs again (render with
#' --fresh after running that script).
read_sheet <- function(name) {
  path <- file.path("90_support", "data", "sheets", paste0(name, "_sheet.json"))
  if (!file.exists(path)) {
    stop("FAIL-FAST: no sheet at '", path, "': run python 90_support/tools/sheet_to_course.py.", call. = FALSE)
  }
  jsonlite::fromJSON(path, simplifyVector = FALSE)
}

#' Open and close one panel of a sheet across the page's wide column: the sheet's own look, in its
#' own scoped styles (90_support/assets/css/sheet-<name>.css). Markdown may sit between the two
#' calls. `widget` names a script in 90_support/assets/js/widgets/ that the course starts on it.
#' `sheet = FALSE` leaves out the sheet's own panel, for parts that sit outside it on the sheet
sheet_open <- function(name, widget = NULL, sheet = TRUE) {
  cat("\n::: {.column-screen-inset-right}\n\n")
  raw_html(sprintf('<div class="mip-standalone mip-standalone-%s"%s>%s', name,
                   if (is.null(widget)) "" else sprintf(' data-widget="%s"', widget),
                   if (sheet) '<div class="ms-sheet">' else ""))
}
sheet_close <- function(sheet = TRUE) {
  raw_html(if (sheet) "</div></div>" else "</div>")
  cat(":::\n\n")
}

#' Show a code file in a fold-out block, so a page can share code with other pages and still
#' let the reader see it. Use in a chunk with `echo: false` and `results: asis`.
show_code <- function(path, summary = paste("Show the code in", path)) {
  if (!file.exists(path)) stop("FAIL-FAST: no file at '", path, "'.", call. = FALSE)
  cat("<details class=\"code-fold\">\n<summary>", summary, "</summary>\n\n```r\n",
      paste(readLines(path, warn = FALSE, encoding = "UTF-8"), collapse = "\n"),
      "\n```\n\n</details>\n", sep = "")
}

# ==== 2. the tiny two-variable instances =========================================================

# YAML treats a bare y or n as TRUE or FALSE. Our instances have a variable called y, so keep it.
yaml_keep_yn <- list("bool#yes" = function(x) if (x %in% c("y", "Y")) x else TRUE,
                         "bool#no"  = function(x) if (x %in% c("n", "N")) x else FALSE)

read_instance <- function(id) {
  all <- yaml::read_yaml(file.path("90_support", "data", "instances.yml"), handlers = yaml_keep_yn)
  if (is.null(all[[id]])) stop("FAIL-FAST: no instance called '", id, "' in 90_support/data/instances.yml", call. = FALSE)
  all[[id]]
}

#' Solve a two-variable instance with HiGHS.
#' integer = FALSE gives the linear programme; TRUE forces whole numbers; NULL uses the instance.
solve_instance <- function(inst, integer = NULL) {
  if (is.null(integer)) integer <- isTRUE(inst$integer)
  A   <- do.call(rbind, lapply(inst$cons, function(k) as.numeric(k$a)))
  b   <- vapply(inst$cons, function(k) as.numeric(k$b), numeric(1))
  op  <- vapply(inst$cons, function(k) k$op, character(1))
  ids <- vapply(inst$cons, function(k) k$id, character(1))
  r <- highs::highs_solve(
    L = as.numeric(inst$c), lower = c(0, 0), upper = c(Inf, Inf),
    A = A, lhs = ifelse(op == "<=", -Inf, b), rhs = ifelse(op == ">=", Inf, b),
    types = if (integer) c("I", "I") else c("C", "C"),
    maximum = identical(inst$sense, "max"),
    control = highs::highs_control(log_to_console = FALSE)
  )
  out <- list(status = r$status_message, x = r$primal_solution[1], y = r$primal_solution[2],
              value = r$objective_value)
  if (!integer) out$duals <- stats::setNames(r$solver_msg$row_dual, ids)
  out
}

# ==== 3. a general wrapper around HiGHS ==========================================================

#' Solve  max/min obj . x  subject to  lhs <= A x <= rhs,  lower <= x <= upper.
#' types: "I" whole numbers, "C" continuous (one value, or one per variable).
#' Returns the plan, its value, and what the solver reported about the search.
solve_model <- function(obj, A, lhs, rhs, maximum = FALSE, types = "I", lower = 0, upper = 1,
                        time_limit = 60, rel_gap = NULL, threads = NULL) {
  n <- length(obj)
  ctrl <- list(log_to_console = FALSE, time_limit = as.numeric(time_limit))
  if (!is.null(rel_gap)) ctrl$mip_rel_gap <- as.numeric(rel_gap)
  if (!is.null(threads)) ctrl$threads <- as.integer(threads)
  t0 <- proc.time()[["elapsed"]]
  r <- highs::highs_solve(
    L = as.numeric(obj), lower = rep_len(lower, n), upper = rep_len(upper, n),
    A = A, lhs = lhs, rhs = rhs, types = rep_len(types, n), maximum = maximum,
    control = do.call(highs::highs_control, ctrl)
  )
  list(
    x = r$primal_solution, value = r$objective_value, status = r$status_message,
    seconds = proc.time()[["elapsed"]] - t0,
    nodes = r$info$mip_node_count, gap = r$info$mip_gap, bound = r$info$mip_dual_bound,
    lp_iterations = r$info$simplex_iteration_count
  )
}

# ==== 4. a synthetic toy landscape ===============================================================
# Everything below is invented data. It exists to make pictures and to compare methods fairly.

#' A square landscape of sites with a cost each, and species that each occupy a patch of it.
#' A quarter of the species are widespread; the rest have small ranges. Land is dearer near the
#' "town" in the bottom-left corner.
make_landscape <- function(seed = 1, n_side = 8, n_species = 20) {
  set.seed(seed)
  sites <- expand.grid(col = seq_len(n_side), row = seq_len(n_side))
  sites$id <- seq_len(nrow(sites))
  n <- nrow(sites)
  d_town <- sqrt((sites$col - 1)^2 + (sites$row - 1)^2) / (sqrt(2) * (n_side - 1))
  sites$cost <- pmin(5, pmax(1, round(5 - 3.2 * d_town + stats::rnorm(n, 0, 0.7))))
  presence <- matrix(0L, n, n_species)
  for (s in seq_len(n_species)) {
    cx <- stats::runif(1, 1, n_side)
    cy <- stats::runif(1, 1, n_side)
    widespread <- s <= round(0.25 * n_species)
    radius <- (if (widespread) stats::runif(1, 0.45, 0.70) else stats::runif(1, 0.12, 0.30)) * n_side
    d <- sqrt((sites$col - cx)^2 + (sites$row - cy)^2)
    presence[, s] <- stats::rbinom(n, 1, 0.85 * stats::plogis(4 * (1 - d / radius)))
    if (sum(presence[, s]) == 0) presence[which.min(d), s] <- 1L
  }
  sites$richness <- rowSums(presence)
  list(sites = sites, presence = presence, n_side = n_side, n_species = n_species, seed = seed)
}

species_covered <- function(land, selected) {
  if (length(selected) == 0) return(0L)
  sum(colSums(land$presence[selected, , drop = FALSE]) > 0)
}
plan_cost <- function(land, selected) sum(land$sites$cost[selected])

#' Way 1: score every site (here: number of species), then go down the ranking while money lasts.
plan_by_ranking <- function(land, budget) {
  ord <- order(-land$sites$richness, land$sites$cost, land$sites$id)
  chosen <- integer(0)
  left <- budget
  for (i in ord) {
    if (land$sites$cost[i] <= left) { chosen <- c(chosen, i); left <- left - land$sites$cost[i] }
  }
  sort(chosen)
}

#' Way 2: greedy. Repeatedly add the site that brings the most NEW species per dollar.
plan_by_greedy <- function(land, budget) {
  chosen <- integer(0)
  left <- budget
  have <- rep(FALSE, land$n_species)
  repeat {
    gain <- as.numeric(land$presence[, !have, drop = FALSE] %*% rep(1, sum(!have)))
    ok <- land$sites$cost <= left & !(seq_len(nrow(land$sites)) %in% chosen) & gain > 0
    if (!any(ok)) break
    ratio <- ifelse(ok, gain / land$sites$cost, -Inf)
    i <- which.max(ratio)
    chosen <- c(chosen, i)
    left <- left - land$sites$cost[i]
    have <- have | land$presence[i, ] > 0
  }
  sort(chosen)
}

#' Way 3: optimise. A yes/no variable per site and per species; HiGHS proves the best plan.
#' Maximise the number of species covered within the budget; among equally good plans, the
#' cheaper one wins (a tiny cost penalty that can never outweigh one species).
plan_by_optimising <- function(land, budget, time_limit = 30) {
  n <- nrow(land$sites)
  S <- land$n_species
  eps <- 1 / (sum(land$sites$cost) + 1)
  obj <- c(-eps * land$sites$cost, rep(1, S))
  # species s counts only if at least one chosen site holds it:  z_s - sum_i presence[i, s] x_i <= 0
  A_cover <- cbind(-t(land$presence), diag(S))
  A <- rbind(A_cover, c(land$sites$cost, rep(0, S)))
  r <- solve_model(obj, A, lhs = rep(-Inf, S + 1), rhs = c(rep(0, S), budget),
                   maximum = TRUE, types = "I", time_limit = time_limit)
  chosen <- which(r$x[seq_len(n)] > 0.5)
  list(selected = chosen, covered = species_covered(land, chosen), cost = plan_cost(land, chosen),
       status = r$status, seconds = r$seconds, nodes = r$nodes, gap = r$gap)
}

#' Cheapest set of sites that holds every species at least `target` times (the "minimum set").
plan_min_set <- function(land, target = 1, time_limit = 30) {
  n <- nrow(land$sites)
  need <- pmin(target, colSums(land$presence))
  r <- solve_model(land$sites$cost, t(land$presence), lhs = need, rhs = rep(Inf, land$n_species),
                   maximum = FALSE, types = "I", time_limit = time_limit)
  chosen <- which(r$x > 0.5)
  list(selected = chosen, cost = plan_cost(land, chosen), covered = species_covered(land, chosen),
       status = r$status, seconds = r$seconds, nodes = r$nodes, gap = r$gap)
}

# ==== 5. a larger model for solver logs and timings (modules B6 and B8) ==========================

#' The "clumped coverage" model. Choose sites to protect as many species as possible within a
#' budget, with a small reward for every pair of neighbouring sites that are both chosen, so that
#' plans are less scattered. Variables, in this order:
#'   x  one per site           1 if the site is chosen
#'   z  one per species        1 if the species is covered
#'   w  one per neighbour pair 1 if both sites of the pair are chosen
#' Returned in the matrix form a solver takes, with the constraint matrix stored sparsely.
build_clumped_cover <- function(land, budget, reward = 0.15) {
  n  <- nrow(land$sites)
  S  <- land$n_species
  ns <- land$n_side
  right <- which(land$sites$col < ns)
  up    <- which(land$sites$row < ns)
  pairs <- rbind(cbind(right, right + 1), cbind(up, up + ns))
  m  <- nrow(pairs)
  nv <- n + S + m
  # z_s - sum of x over the sites holding species s <= 0
  A_cover <- cbind(-Matrix::Matrix(t(land$presence), sparse = TRUE), Matrix::Diagonal(S),
                   Matrix::Matrix(0, S, m, sparse = TRUE))
  # total cost <= budget
  A_budget <- Matrix::sparseMatrix(i = rep(1, n), j = seq_len(n), x = land$sites$cost, dims = c(1, nv))
  # w_ij <= x_i  and  w_ij <= x_j   (w can be 1 only if both of its sites are chosen)
  link <- function(side) {
    Matrix::sparseMatrix(i = rep(seq_len(m), 2), j = c(pairs[, side], n + S + seq_len(m)),
                         x = rep(c(-1, 1), each = m), dims = c(m, nv))
  }
  A <- rbind(A_cover, A_budget, link(1), link(2))
  list(obj = c(rep(0, n), rep(1, S), rep(reward, m)), A = A,
       lhs = rep(-Inf, nrow(A)), rhs = c(rep(0, S), budget, rep(0, 2 * m)),
       n_sites = n, n_species = S, n_pairs = m, pairs = pairs)
}
