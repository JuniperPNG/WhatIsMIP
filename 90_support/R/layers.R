# =================================================================================================
# layers.R — the invented raster world of lab D4, from which a decision table is built
# =================================================================================================
# USAGE    source("90_support/R/course_helpers.R"); source("90_support/R/coffee.R");
#          source("90_support/R/layers.R")
# CONTENTS make_layer_world(): fine-grained rasters over a square of plots, and the plots as polygons
#          sample_borer(): field samples of borer infestation, as a survey would collect them
# THE TOY  A square of n_side x n_side plots, each 100 m by 100 m (one hectare), seen as rasters of
#          10 m cells. Layers: land cover (coffee or open), elevation, coffee value per hectare,
#          restoration cost per hectare, and the TRUE share of coffee lost to the borer, which the
#          lab pretends not to know: it is what field samples are drawn from and what plans are
#          finally scored against. Infestation falls with elevation, as several field studies report.
# RULE     As for 90_support/R/coffee.R: never change a function in place once a page uses it.
# DATA     All invented.
# =================================================================================================

suppressPackageStartupMessages({
  library(terra)
  library(sf)
})

#' Fine-grained rasters over a square of plots, and the plots as polygons.
#' Returns rasters (a SpatRaster with five layers) and plots (an sf table, one polygon per plot).
make_layer_world <- function(seed = 21, n_side = 10, cells_per_plot = 10, coffee_share = 0.55) {
  set.seed(seed)
  cell <- 100 / cells_per_plot                         # metres
  n    <- n_side * cells_per_plot                      # cells along a side
  ext  <- c(0, n_side * 100, 0, n_side * 100)
  r    <- terra::rast(nrows = n, ncols = n, xmin = ext[1], xmax = ext[2], ymin = ext[3], ymax = ext[4],
                      crs = "")                        # an invented place: metres from the corner, no map projection
  xy   <- terra::crds(r)                               # cell centres, row by row from the top
  bump <- function(k, width) {                         # a smooth random surface
    cx <- runif(k, ext[1], ext[2]); cy <- runif(k, ext[3], ext[4]); w <- rnorm(k)
    rowSums(sapply(seq_len(k), function(j) w[j] * exp(-((xy[, 1] - cx[j])^2 + (xy[, 2] - cy[j])^2) / width^2)))
  }
  z <- function(s) (s - mean(s)) / stats::sd(s)
  s_use  <- z(bump(7, 260)); s_val <- z(bump(6, 300)); s_cost <- z(bump(6, 300)); s_dmg <- z(bump(5, 350))
  elev   <- 1350 + 220 * (xy[, 2] / ext[4]) + 60 * z(bump(5, 400))            # higher to the north
  coffee <- s_use + stats::rnorm(nrow(xy), 0, 0.25) > stats::quantile(s_use, 1 - coffee_share)
  value  <- ifelse(coffee, pmax(2.5, 8 + 2.2 * s_val + stats::rnorm(nrow(xy), 0, 0.9)), 0)       # $1,000 per ha a year
  cost   <- pmax(1.5, 3.5 + 0.9 * s_cost + stats::rnorm(nrow(xy), 0, 0.3))                       # $1,000 per ha
  eta    <- -1.1 - 0.006 * (elev - 1450) + 0.35 * s_dmg                       # infestation falls with height
  damage <- ifelse(coffee, pmin(0.6, plogis(eta)), NA)                        # the truth, unknown to the lab
  values <- cbind(coffee = as.numeric(coffee), elevation = elev, value = value, cost_forest = cost, true_damage = damage)
  layers <- terra::rast(r, nlyrs = 5)
  terra::values(layers) <- values
  names(layers) <- colnames(values)
  grid <- expand.grid(col = seq_len(n_side), row = seq_len(n_side))
  polys <- lapply(seq_len(nrow(grid)), function(i) {
    x0 <- (grid$col[i] - 1) * 100; y0 <- (grid$row[i] - 1) * 100
    sf::st_polygon(list(matrix(c(x0, y0, x0 + 100, y0, x0 + 100, y0 + 100, x0, y0 + 100, x0, y0), ncol = 2, byrow = TRUE)))
  })
  plots <- sf::st_sf(id = seq_len(nrow(grid)), col = grid$col, row = grid$row,
                     geometry = sf::st_sfc(polys))
  list(rasters = layers, plots = plots, cell = cell)
}

#' Field samples of borer infestation: n coffee cells chosen at random, 100 berries counted in each.
sample_borer <- function(world, n = 60, berries = 100, seed = 5) {
  set.seed(seed)
  v <- terra::values(world$rasters)
  candidates <- which(v[, "coffee"] == 1)
  pick <- sort(sample(candidates, n))
  xy <- terra::xyFromCell(world$rasters, pick)
  data.frame(x = xy[, 1], y = xy[, 2], elevation = v[pick, "elevation"], berries = berries,
             infested = stats::rbinom(n, berries, v[pick, "true_damage"]))
}
