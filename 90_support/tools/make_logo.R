# ==================================================================================================
# make_logo.R  -  course identity: draws the WhatIsMIP logo
# ==================================================================================================
#
# Aim
#   Draw the course logo in code, so that it can be redrawn exactly and changed by editing a few
#   numbers: a mark (a matrix of coloured cells between brackets, with a tree growing from one dark
#   purple cell), a lock-up of that mark above the name "WhatIsMIP", and the browser-tab icon
#
# Context
#   The look follows the logos of the author's earlier GitHub projects: a flat drawing with dark
#   purple outlines, viridis colours, gold accents, and a name split into purple, green and gold
#   parts. The matrix stands for a model, a table of decisions over a landscape; the dark purple cell
#   is the lowest value on the viridis scale, a degraded place, and the tree growing from it is the
#   decision the course is about: where to restore. The chosen cell keeps the gold outline of a
#   selection. The first draft (a mouse pointer on a gold cell, on a light tile) is kept in
#   _archive/whatismip-logo-draft1_10122026/
#
# Reasoning
#   - Every file has a transparent background. Dark purple lines vanish on a dark page, so each file
#     comes in two versions: one for light grounds (dark purple lines and lettering) and one for dark
#     grounds (pale lavender lines and lettering). The cells keep their viridis colours in both
#   - On dark grounds the plain dark purple cells get a mid-purple outline. Without it their contrast
#     with the course's dark page is only 1.2 to 1, and the matrix loses its lower left corner; the
#     outline's colour has 3.7 to 1. In the mark alone the outline is twice as thick as in the
#     lock-up: the navigation bar shows the mark only 40 px high, where the lock-up's outline would
#     be a third of a pixel wide and blur away on an ordinary screen
#   - The browser-tab icon is one dark purple cell with its gold outline and the tree. The whole mark
#     would not be readable at 16 pixels. It is written directly as a few SVG shapes
#   - Each drawing is cropped to its content with a thin margin, so it fills the space it is given
#   - One set of drawing functions, two devices: svglite writes the SVG files and ragg the PNG files,
#     so the two formats cannot drift apart
#   - The name is set in Montserrat Bold (SIL Open Font License 1.1) and turned into outlines with
#     systemfonts::glyph_outline(). The files hold shapes, not text: they look the same on every
#     computer and no font file is shipped. Aptos, the course's text font, is not installed on the
#     computer that drew the logo, and the course never ships it
#   - A thin outline in each letter's own colour makes Montserrat Bold a little heavier and rounder,
#     closer to the lettering of the earlier logos
#   - The crown's outline is drawn as larger discs in the line colour under smaller discs in green,
#     so the overlapping circles read as one crown with one outline
#
# Workflow
#   1. Settings: colours, sizes, the font file
#   2. Lettering: shape "WhatIsMIP" and turn each letter into outlines, with checks
#   3. Drawing: the matrix, the brackets and the tree; the mark and the lock-up, cropped
#   4. Files: SVG and PNG, light and dark versions, in 90_support/assets/img/; the browser-tab icon
#   5. Checks: no text, font names or file paths in the SVG files; transparent backgrounds; each
#      version's own line colour; the outline on the dark cells, in the dark versions only and as
#      thick as set below
#
# Inputs
#   - Montserrat Bold (weight 700) as a .ttf file. The script finds the copy that ships with the R
#     package gfonts, or an installed Montserrat Bold; the environment variable WHATISMIP_FONT can
#     name another file
#
# Outputs (90_support/assets/img/). The logo files have transparent backgrounds
#   - whatismip-mark.svg, whatismip-mark.png (512 px wide): the mark for light grounds; the light
#     theme's navigation bar
#   - whatismip-mark-dark.svg, whatismip-mark-dark.png: the mark for dark grounds; the dark theme's
#     navigation bar
#   - whatismip-logo.svg, whatismip-logo.png (1024 px wide): the lock-up for light grounds and print
#   - whatismip-logo-dark.svg, whatismip-logo-dark.png: the lock-up for dark grounds (the repository
#     page shows it to readers who use GitHub's dark theme)
#   - favicon.svg: the browser-tab icon, on every page
#
# How to run
#   From the course folder:  Rscript 90_support/tools/make_logo.R
#   To check the files already in 90_support/assets/img/ without drawing them again:
#                            Rscript 90_support/tools/make_logo.R --check-only
#
# How to read the results
#   Open the PNG files on a light and on a dark background. The console lists the letters and their
#   holes, the size of each drawing, each file written, and the checks that passed
#
# ==================================================================================================


# ---- 1. Settings ---------------------------------------------------------------------------------

cat("\n== 1. Settings\n")

for (pkg in c("systemfonts", "textshaping", "svglite", "ragg", "png")) {
  if (!requireNamespace(pkg, quietly = TRUE)) stop("The R package ", pkg, " is needed")
}
library(grid)

OUT_DIR <- file.path("90_support", "assets", "img")
if (!dir.exists(OUT_DIR)) stop("Run this script from the course folder: 90_support/assets/img/ was not found")
CHECK_ONLY <- "--check-only" %in% commandArgs(trailingOnly = TRUE)

# Colours: the course's viridis steps for the cells, a warm gold for the accents
PURPLE     <- "#440154"   # viridis 0: the degraded cell; lines and "What" on light grounds
BLUE       <- "#3b528b"   # viridis 0.25
TEAL       <- "#21918c"   # viridis 0.5
GREEN      <- "#5ec962"   # viridis 0.75: cells and the tree's crown
GREEN_TEXT <- "#22a884"   # viridis 0.6: "Is", darker than GREEN so that it reads on a light ground
GOLD       <- "#f2b300"   # the chosen cell's outline and "MIP", as in the earlier logos
PALE       <- "#ddd0ee"   # lines and "What" on dark grounds: a pale lavender, so the purple family stays
CELL_EDGE  <- "#8a63a6"   # outline of the plain dark purple cells on dark grounds, where they would vanish
CELL_COLOURS <- c(PURPLE, BLUE, TEAL, GREEN)

VERSIONS <- list(
  light = list(ink = PURPLE, edge = NA,        suffix = ""),       # light pages, print, GitHub's light theme
  dark  = list(ink = PALE,   edge = CELL_EDGE, suffix = "-dark")   # the course's dark theme, GitHub's dark theme
)

# The matrix, in design units with y running down; the top-left cell's corner is (0, 0)
CELL <- 150
GAP  <- 18
CELL_VALUES <- rbind(     # 0 purple to 3 green, NA the chosen cell; the first row is the top one
  c(2, 3, NA, 3),
  c(1, 2,  3, 2),
  c(0, 1,  2, 3),
  c(0, 0,  1, 2)
)
N_CELLS       <- nrow(CELL_VALUES)
GRID_SPAN     <- N_CELLS * CELL + (N_CELLS - 1) * GAP
CHOSEN_FILL   <- PURPLE   # the degraded place the tree grows from
CHOSEN_STROKE <- 14       # gold outline of the chosen cell
EDGE_WIDTH    <- c(mark = 20, lockup = 10)   # outline of the plain dark purple cells, drawn inside the cell

BRACKET_WIDTH    <- 34
BRACKET_ARM      <- 80
BRACKET_GAP      <- 40    # between a bracket and the cells
BRACKET_OVERHANG <- 46    # how far the brackets reach above and below the cells

# The tree, relative to the top centre of the chosen cell's gold outline (y up is negative)
TREE_SCALE <- 1.2         # one number to make the whole tree larger or smaller
CROWN <- TREE_SCALE * data.frame(   # three overlapping circles and one that closes the gap below them
  dx = c(0,   -80,  80,    0),
  dy = c(-218, -162, -162, -150),
  r  = c(92,   66,   66,   70)
)
CROWN_LINE <- 16          # width of the crown's outline, the same at every tree size
TRUNK <- TREE_SCALE * rbind(        # base on the gold outline, top hidden inside the crown
  c(-26, 0), c(26, 0), c(16, -120), c(-16, -120)
)

MARGIN <- 12              # empty border around every drawing, in design units

# The lock-up: the mark above the name
WORD              <- "WhatIsMIP"
WORD_PARTS        <- c("What", "Is", "MIP")
WORD_WIDTH        <- 860
WORD_STROKE       <- 8    # outline in each letter's own colour
WORD_TRACKING     <- 30   # extra letter spacing in thousandths of an em, so that thicker letters do not touch
LOCKUP_MARK_SCALE <- 0.72
LOCKUP_GAP        <- 44

stopifnot(paste(WORD_PARTS, collapse = "") == WORD)

find_font <- function() {
  from_env <- Sys.getenv("WHATISMIP_FONT", unset = "")
  if (nzchar(from_env)) return(from_env)
  pattern <- file.path("gfonts", "assets", "fonts", "montserrat", "montserrat-*-latin-700.ttf")
  libraries <- c(.libPaths(), Sys.glob(file.path(Sys.getenv("LOCALAPPDATA"), "R", "win-library", "*")))
  in_gfonts <- unlist(lapply(libraries, function(lib) Sys.glob(file.path(lib, pattern))))
  installed <- systemfonts::system_fonts()
  in_system <- installed$path[installed$family == "Montserrat" & installed$weight == "bold" & !installed$italic]
  candidates <- unique(c(in_gfonts, in_system))
  candidates <- candidates[file.exists(candidates)]
  if (length(candidates) == 0) stop("Montserrat Bold was not found: install it, or set WHATISMIP_FONT to a .ttf file")
  candidates[[1]]
}

FONT_FILE <- find_font()
cat("  font file:", basename(FONT_FILE), "\n")
cat("  matrix:", N_CELLS, "x", N_CELLS, "cells of", CELL, "units;", length(VERSIONS), "versions:",
    paste(names(VERSIONS), collapse = ", "), "\n")


# ---- 2. Lettering --------------------------------------------------------------------------------

cat("\n== 2. Lettering\n")

SHAPE_SIZE <- 200         # points; only the proportions are used, this sets the detail of the curves

shaped <- textshaping::shape_text(WORD, path = FONT_FILE, size = SHAPE_SIZE, tracking = WORD_TRACKING)
glyphs <- shaped$shape
cat("  glyphs shaped:", nrow(glyphs), "for", nchar(WORD), "letters\n")
stopifnot(nrow(glyphs) == nchar(WORD))     # one glyph per letter, so each letter can take its part's colour
if ("font_path" %in% names(glyphs)) {
  stopifnot(all(basename(glyphs$font_path) == basename(FONT_FILE)))   # no letter came from a fallback font
}

# shape_text() numbers the glyphs of the string in "glyph" and gives their place in the font file in
# "index"; glyph_outline() needs the place in the font file
letter_outline <- function(k) {
  one <- systemfonts::glyph_outline(glyphs$index[k], path = FONT_FILE, size = SHAPE_SIZE, tolerance = 0.05)
  stopifnot(nrow(one) > 0)
  data.frame(letter = k, contour = one$contour, x = one$x + glyphs$x_offset[k], y = one$y + glyphs$y_offset[k])
}
outline <- do.call(rbind, lapply(seq_len(nrow(glyphs)), letter_outline))

signed_area <- function(x, y) 0.5 * sum(x * c(y[-1], y[1]) - c(x[-1], x[1]) * y)
contours <- unique(outline[, c("letter", "contour")])
contours$area <- mapply(function(l, k) {
  pts <- outline[outline$letter == l & outline$contour == k, ]
  signed_area(pts$x, pts$y)
}, contours$letter, contours$contour)

# A hole is a contour that turns the other way from the letter's largest contour; the drawing fills
# by the non-zero rule, which leaves such contours open
count_holes <- function(l) {
  a <- contours$area[contours$letter == l]
  outer_sign <- sign(a[which.max(abs(a))])
  sum(sign(a) != outer_sign)
}
letter_table <- data.frame(
  letter   = strsplit(WORD, "")[[1]],
  contours = as.vector(table(factor(contours$letter, levels = seq_len(nrow(glyphs))))),
  holes    = vapply(seq_len(nrow(glyphs)), count_holes, numeric(1)),
  points   = as.vector(table(factor(outline$letter, levels = seq_len(nrow(glyphs)))))
)
print(letter_table, row.names = FALSE)
stopifnot(
  all(letter_table$points > 0),
  letter_table$holes[letter_table$letter == "a"] == 1,   # the counter of "a" must stay open
  letter_table$holes[letter_table$letter == "P"] == 1    # and so must the bowl of "P"
)

WORD_XMIN   <- min(outline$x)
WORD_YMAX   <- max(outline$y)
WORD_YMIN   <- min(outline$y)
WORD_SCALE  <- WORD_WIDTH / (max(outline$x) - WORD_XMIN)
WORD_HEIGHT <- WORD_SCALE * (WORD_YMAX - WORD_YMIN)


# ---- 3. Drawing ----------------------------------------------------------------------------------

cat("\n== 3. Drawing\n")

# Design units are 1/100 inch on the devices below; R line widths are in 1/96 inch
lw <- function(units) units * 0.96

# A placement turns design units (y down) into grid's native units (y up) on a canvas of known height
placement <- function(x0, y0, scale, canvas_height) {
  list(
    x   = function(x) x0 + scale * x,
    y   = function(y) canvas_height - (y0 + scale * y),
    len = function(v) scale * v
  )
}

cell_x <- function(col) (col - 1) * (CELL + GAP)
cell_y <- function(row) (row - 1) * (CELL + GAP)
chosen <- which(is.na(CELL_VALUES), arr.ind = TRUE)
stopifnot(nrow(chosen) == 1, chosen[1, "row"] == 1)     # the tree needs the open space above the top row
CHOSEN_X  <- cell_x(chosen[1, "col"])
CHOSEN_Y  <- cell_y(chosen[1, "row"])
TREE_BASE <- c(CHOSEN_X + CELL / 2, CHOSEN_Y - CHOSEN_STROKE / 2)

BRACKET_TOP    <- -BRACKET_OVERHANG
BRACKET_BOTTOM <- GRID_SPAN + BRACKET_OVERHANG
left_bracket <- function() {
  l <- -BRACKET_GAP - BRACKET_WIDTH
  a <- l + BRACKET_ARM
  w <- BRACKET_WIDTH
  cbind(
    x = c(l, a, a, l + w, l + w, a, a, l),
    y = c(BRACKET_TOP, BRACKET_TOP, BRACKET_TOP + w, BRACKET_TOP + w,
          BRACKET_BOTTOM - w, BRACKET_BOTTOM - w, BRACKET_BOTTOM, BRACKET_BOTTOM)
  )
}
BRACKET_L <- left_bracket()
BRACKET_R <- cbind(x = GRID_SPAN - BRACKET_L[, "x"], y = BRACKET_L[, "y"])

CROWN_X  <- TREE_BASE[1] + CROWN$dx
CROWN_Y  <- TREE_BASE[2] + CROWN$dy
TRUNK_XY <- cbind(x = TREE_BASE[1] + TRUNK[, 1], y = TREE_BASE[2] + TRUNK[, 2])
stopifnot(
  max(TRUNK_XY[, "y"]) <= CHOSEN_Y,                                       # the trunk stands on the cell
  max(CROWN_Y + CROWN$r) + CROWN_LINE / 2 < TREE_BASE[2],                 # and shows between crown and cell
  max(CROWN_X + CROWN$r) + CROWN_LINE / 2 < GRID_SPAN + BRACKET_GAP,      # the crown clears the right bracket
  min(CROWN_X - CROWN$r) - CROWN_LINE / 2 > -BRACKET_GAP                  # and the left one
)

# The mark's extent, cropped to its content
MARK_XMIN <- min(BRACKET_L[, "x"])
MARK_XMAX <- max(BRACKET_R[, "x"])
MARK_YMIN <- min(CROWN_Y - CROWN$r) - CROWN_LINE / 2
MARK_YMAX <- BRACKET_BOTTOM
MARK_W <- ceiling(MARK_XMAX - MARK_XMIN + 2 * MARGIN)
MARK_H <- ceiling(MARK_YMAX - MARK_YMIN + 2 * MARGIN)
cat("  mark:", MARK_W, "x", MARK_H, "units; the tree rises", round(-MARK_YMIN), "units above the matrix\n")

draw_mark <- function(p, ink, edge, edge_width) {
  for (row in seq_len(N_CELLS)) {
    for (col in seq_len(N_CELLS)) {
      value <- CELL_VALUES[row, col]
      if (is.na(value)) next
      inset <- if (value == 0 && !is.na(edge)) edge_width else 0      # keeps the outlined cell the same size
      grid.rect(p$x(cell_x(col) + inset / 2), p$y(cell_y(row) + CELL - inset / 2),
                p$len(CELL - inset), p$len(CELL - inset),
                just = c("left", "bottom"), default.units = "native",
                gp = gpar(fill = CELL_COLOURS[value + 1], col = if (inset > 0) edge else NA,
                          lwd = lw(p$len(inset)), linejoin = "mitre"))
    }
  }
  grid.rect(p$x(CHOSEN_X), p$y(CHOSEN_Y + CELL), p$len(CELL), p$len(CELL),
            just = c("left", "bottom"), default.units = "native",
            gp = gpar(fill = CHOSEN_FILL, col = GOLD, lwd = lw(p$len(CHOSEN_STROKE)), linejoin = "mitre"))
  for (bracket in list(BRACKET_L, BRACKET_R)) {
    grid.polygon(p$x(bracket[, "x"]), p$y(bracket[, "y"]), default.units = "native",
                 gp = gpar(fill = ink, col = NA))
  }
  grid.polygon(p$x(TRUNK_XY[, "x"]), p$y(TRUNK_XY[, "y"]), default.units = "native",
               gp = gpar(fill = ink, col = NA))
  grid.circle(p$x(CROWN_X), p$y(CROWN_Y), p$len(CROWN$r + CROWN_LINE / 2), default.units = "native",
              gp = gpar(fill = ink, col = NA))
  grid.circle(p$x(CROWN_X), p$y(CROWN_Y), p$len(CROWN$r - CROWN_LINE / 2), default.units = "native",
              gp = gpar(fill = GREEN, col = NA))
}

draw_word <- function(x0, top, canvas_height, ink) {
  part_colours   <- c(ink, GREEN_TEXT, GOLD)
  letter_colours <- rep(part_colours, nchar(WORD_PARTS))
  for (k in seq_len(nrow(glyphs))) {
    pts <- outline[outline$letter == k, ]
    grid.path(x0 + WORD_SCALE * (pts$x - WORD_XMIN),
              canvas_height - (top + WORD_SCALE * (WORD_YMAX - pts$y)),
              id = pts$contour, rule = "winding", default.units = "native",
              gp = gpar(fill = letter_colours[k], col = letter_colours[k], lwd = lw(WORD_STROKE), linejoin = "round"))
  }
}

# The lock-up: the mark centred above the name, cropped to both
MARK_DRAWN_W   <- LOCKUP_MARK_SCALE * (MARK_XMAX - MARK_XMIN)
LOCKUP_W       <- ceiling(max(WORD_WIDTH + WORD_STROKE, MARK_DRAWN_W) + 2 * MARGIN)
LOCKUP_MARK_X0 <- (LOCKUP_W - MARK_DRAWN_W) / 2 - LOCKUP_MARK_SCALE * MARK_XMIN
LOCKUP_MARK_Y0 <- MARGIN - LOCKUP_MARK_SCALE * MARK_YMIN
WORD_TOP       <- MARGIN + LOCKUP_MARK_SCALE * (MARK_YMAX - MARK_YMIN) + LOCKUP_GAP
LOCKUP_H       <- ceiling(WORD_TOP + WORD_HEIGHT + WORD_STROKE / 2 + MARGIN)
cat("  lock-up:", LOCKUP_W, "x", LOCKUP_H, "units; name", WORD_WIDTH, "wide\n")

paint <- function(width, height, content) {
  grid.newpage()
  pushViewport(viewport(xscale = c(0, width), yscale = c(0, height)))
  content(height)
  popViewport()
}
# force() fixes each version's colours when its drawing function is made; without it, R would look
# the colours up only when drawing, after the loop below had moved on to the last version
mark_content <- function(ink, edge) {
  force(ink)
  force(edge)
  function(height) {
    draw_mark(placement(MARGIN - MARK_XMIN, MARGIN - MARK_YMIN, 1, height), ink, edge, EDGE_WIDTH[["mark"]])
  }
}
lockup_content <- function(ink, edge) {
  force(ink)
  force(edge)
  function(height) {
    draw_mark(placement(LOCKUP_MARK_X0, LOCKUP_MARK_Y0, LOCKUP_MARK_SCALE, height), ink, edge, EDGE_WIDTH[["lockup"]])
    draw_word((LOCKUP_W - WORD_WIDTH) / 2, WORD_TOP, height, ink)
  }
}

# The browser-tab icon, on a 32 x 32 grid: one dark purple cell with its gold outline, and the tree
ICON <- paste0(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">',
  sprintf('<rect x="1.5" y="1.5" width="29" height="29" fill="%s" stroke="%s" stroke-width="3"/>', CHOSEN_FILL, GOLD),
  sprintf('<path d="M14 29H18L17.2 17H14.8Z" fill="%s"/>', PALE),
  sprintf('<g fill="%s">', GREEN),
  '<circle cx="16" cy="10.6" r="5.6"/><circle cx="11.2" cy="15" r="4.6"/>',
  '<circle cx="20.8" cy="15" r="4.6"/><circle cx="16" cy="15.6" r="4.4"/></g></svg>'
)
ICON_FILE <- "favicon.svg"


# ---- 4. Files ------------------------------------------------------------------------------------

cat("\n== 4. Files\n")

OUTPUTS <- list()
for (v in names(VERSIONS)) {
  ink  <- VERSIONS[[v]]$ink
  edge <- VERSIONS[[v]]$edge
  sfx  <- VERSIONS[[v]]$suffix
  OUTPUTS <- c(OUTPUTS, list(
    list(file = paste0("whatismip-mark", sfx, ".svg"), w = MARK_W,   h = MARK_H,   content = mark_content(ink, edge),   px = NA,   ink = ink, edge = edge, kind = "mark"),
    list(file = paste0("whatismip-mark", sfx, ".png"), w = MARK_W,   h = MARK_H,   content = mark_content(ink, edge),   px = 512,  ink = ink, edge = edge, kind = "mark"),
    list(file = paste0("whatismip-logo", sfx, ".svg"), w = LOCKUP_W, h = LOCKUP_H, content = lockup_content(ink, edge), px = NA,   ink = ink, edge = edge, kind = "lockup"),
    list(file = paste0("whatismip-logo", sfx, ".png"), w = LOCKUP_W, h = LOCKUP_H, content = lockup_content(ink, edge), px = 1024, ink = ink, edge = edge, kind = "lockup")
  ))
}

if (CHECK_ONLY) {
  cat("  --check-only: nothing drawn; the checks below read the files already in", OUT_DIR, "\n")
} else {
  for (o in OUTPUTS) {
    path <- file.path(OUT_DIR, o$file)
    if (is.na(o$px)) {
      svglite::svglite(path, width = o$w / 100, height = o$h / 100, bg = "transparent")
    } else {
      ragg::agg_png(path, width = o$w / 100, height = o$h / 100, units = "in",
                    res = o$px / (o$w / 100), background = "transparent")
    }
    paint(o$w, o$h, o$content)
    invisible(dev.off())
    size <- if (is.na(o$px)) "vector" else paste0(o$px, " x ", round(o$px * o$h / o$w), " px")
    cat(sprintf("  %-26s %-15s %6.1f KB\n", o$file, size, file.size(path) / 1024))
  }
  icon_path <- file.path(OUT_DIR, ICON_FILE)
  writeLines(ICON, icon_path)
  cat(sprintf("  %-26s %-15s %6.1f KB\n", ICON_FILE, "vector", file.size(icon_path) / 1024))
}


# ---- 5. Checks -----------------------------------------------------------------------------------

cat("\n== 5. Checks\n")

# Each version must carry its own line colour: the middle of the left bracket's upright is sampled
# in every PNG, and the SVG files are searched for the other versions' line colours
ALL_INKS <- toupper(vapply(VERSIONS, function(v) v$ink, character(1)))
pixel_at <- function(o, x_design, y_design) {
  if (o$kind == "mark") {
    x_units <- MARGIN - MARK_XMIN + x_design
    y_units <- MARGIN - MARK_YMIN + y_design
  } else {
    x_units <- LOCKUP_MARK_X0 + LOCKUP_MARK_SCALE * x_design
    y_units <- LOCKUP_MARK_Y0 + LOCKUP_MARK_SCALE * y_design
  }
  px_per_unit <- o$px / o$w
  c(row = round(y_units * px_per_unit), col = round(x_units * px_per_unit))
}
bracket_pixel <- function(o) pixel_at(o, min(BRACKET_L[, "x"]) + BRACKET_WIDTH / 2, GRID_SPAN / 2)

# The plain dark purple cells: outlined in the dark versions, left plain in the light ones. Sampled in
# the bottom-left cell, going in from its left edge: in the middle of the outline, 3 units before its
# inner end and 3 units after it, so that an outline of the wrong thickness is found too
stopifnot(CELL_VALUES[N_CELLS, 1] == 0)
cell_pixel <- function(o, depth) pixel_at(o, cell_x(1) + depth, cell_y(N_CELLS) + CELL / 2)
as_fraction <- function(colour) as.vector(grDevices::col2rgb(colour)) / 255

# In the SVG files a design unit is 0.72 points, and the lock-up draws the mark at its own scale
svg_outlines <- function(text) {
  found <- regmatches(text, gregexpr(paste0("stroke-width: [0-9.]+; stroke: ", CELL_EDGE), text, ignore.case = TRUE))[[1]]
  as.numeric(sub("^stroke-width: ([0-9.]+);.*$", "\\1", found))
}
wanted_outline <- function(o) 0.72 * EDGE_WIDTH[[o$kind]] * if (o$kind == "mark") 1 else LOCKUP_MARK_SCALE
N_DARK_CELLS <- sum(CELL_VALUES == 0, na.rm = TRUE)

for (o in OUTPUTS) {
  path <- file.path(OUT_DIR, o$file)
  if (is.na(o$px)) {
    text <- paste(readLines(path, warn = FALSE), collapse = "\n")
    shapes <- lengths(regmatches(text, gregexpr("<(path|polygon|rect|circle|line|polyline)[ >]", text)))
    full_rects <- regmatches(text, gregexpr("<rect width='100%'[^>]*>", text))[[1]]
    other_inks <- setdiff(ALL_INKS, toupper(c(o$ink, CELL_COLOURS)))
    checks <- c(
      "no text elements" = !grepl("<text", text, fixed = TRUE),
      "no font names"    = !grepl("font-family", text, fixed = TRUE),
      "no file paths"    = !grepl("(^|[^A-Za-z])[A-Za-z]:[\\\\/]|[\\\\/]Users[\\\\/]", text),
      "clear background" = all(grepl("fill: none", full_rects, fixed = TRUE)),
      "own line colour"  = grepl(toupper(o$ink), toupper(text), fixed = TRUE) &&
                           !any(vapply(other_inks, grepl, logical(1), x = toupper(text), fixed = TRUE)),
      "dark cells"       = if (is.na(o$edge)) !grepl(CELL_EDGE, text, ignore.case = TRUE) else
                             length(svg_outlines(text)) == N_DARK_CELLS &&
                             all(abs(svg_outlines(text) - wanted_outline(o)) < 0.01),
      "shapes drawn"     = shapes > 20
    )
    detail <- paste0(shapes, " shapes")
  } else {
    img <- png::readPNG(path)
    n_row <- dim(img)[1]
    n_col <- dim(img)[2]
    corners <- c(img[1, 1, 4], img[1, n_col, 4], img[n_row, 1, 4], img[n_row, n_col, 4])
    drawn <- mean(img[, , 4] > 0.5)
    at <- bracket_pixel(o)
    sampled <- img[at["row"], at["col"], 1:3]
    outline_width <- EDGE_WIDTH[[o$kind]]
    colour_at <- function(depth) {
      spot <- cell_pixel(o, depth)
      img[spot["row"], spot["col"], 1:3]
    }
    differs <- function(depth, colour) max(abs(colour_at(depth) - as_fraction(colour)))
    sampled_edge <- colour_at(outline_width / 2)
    outline_colour <- if (is.na(o$edge)) PURPLE else o$edge
    checks <- c(
      "four channels"   = dim(img)[3] == 4,
      "clear corners"   = all(corners == 0),
      "own line colour" = max(abs(sampled - as_fraction(o$ink))) < 0.05,
      "dark cells"      = differs(outline_width / 2, outline_colour) < 0.05 &&
                          differs(outline_width - 3, outline_colour) < 0.05 && differs(outline_width + 3, PURPLE) < 0.05,
      "drawing present" = drawn > 0.15
    )
    detail <- sprintf("%.0f%% of pixels drawn; bracket pixel %s, dark cell's edge %s", 100 * drawn,
                      grDevices::rgb(sampled[1], sampled[2], sampled[3]),
                      grDevices::rgb(sampled_edge[1], sampled_edge[2], sampled_edge[3]))
  }
  cat(sprintf("  %-26s %s (%s)\n", o$file, paste(names(checks), ifelse(checks, "ok", "FAILED"), collapse = "; "), detail))
  if (!all(checks)) stop("Check failed for ", o$file)
}

icon_text <- paste(readLines(file.path(OUT_DIR, ICON_FILE), warn = FALSE), collapse = "\n")
icon_ok <- identical(icon_text, ICON)
cat(sprintf("  %-26s %s\n", ICON_FILE, if (icon_ok) "as drawn here ok" else "as drawn here FAILED"))
if (!icon_ok) stop("Check failed for ", ICON_FILE, ": it is not the icon this script draws")

cat("\nDone:", length(OUTPUTS) + 1, "files in", OUT_DIR, "\n")
