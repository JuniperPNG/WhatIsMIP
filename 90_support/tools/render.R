# =================================================================================================
# render.R — render the course from a copy OUTSIDE the synced folder, then bring the result back
# =================================================================================================
# WHY      Quarto creates and deletes working folders next to each page while it renders. While
#          the course sits inside Dropbox, the sync client locks those folders and the render
#          stops with "being used by another process". Rendering a mirror in the temp folder
#          avoids that. Once the course lives in its own repository outside a synced folder,
#          plain `quarto render` works and this script is no longer needed.
# USAGE    from R, with the working directory at the course folder:  source("90_support/tools/render.R")
#          from a terminal:  Rscript 90_support/tools/render.R
#          add --fresh (or set options(mip.render.fresh = TRUE)) to re-run every R chunk
# OUTPUT   docs/     the rendered site
#          _freeze/  the stored results of the R chunks (keep these with the sources)
# =================================================================================================

local({
  args  <- commandArgs(trailingOnly = TRUE)
  fresh <- "--fresh" %in% args || isTRUE(getOption("mip.render.fresh"))

  src <- normalizePath(getwd(), winslash = "/")
  if (!file.exists(file.path(src, "_quarto.yml"))) {
    stop("FAIL-FAST: run this from the course folder (the one that contains _quarto.yml).",
         call. = FALSE)
  }
  if (!nzchar(Sys.which("quarto"))) {
    stop("FAIL-FAST: the `quarto` command was not found on the PATH.", call. = FALSE)
  }
  build <- file.path(dirname(normalizePath(tempdir(), winslash = "/")), "mip-course-build")

  # ---- mirror a folder (copy new and changed files, remove files that no longer exist) ----------
  mirror <- function(from, to, exclude_dirs = character(0)) {
    dir.create(to, recursive = TRUE, showWarnings = FALSE)
    if (.Platform$OS.type == "windows") {
      a <- c(shQuote(normalizePath(from, winslash = "\\"), type = "cmd"),
             shQuote(normalizePath(to, winslash = "\\"), type = "cmd"),
             "/MIR", "/NFL", "/NDL", "/NJH", "/NJS", "/NP", "/R:3", "/W:1")
      if (length(exclude_dirs) > 0) a <- c(a, "/XD", exclude_dirs)
      code <- system2("robocopy", a, stdout = FALSE, stderr = FALSE)
      if (code >= 8) stop("FAIL-FAST: copying ", from, " to ", to, " failed (robocopy code ", code, ").",
                          call. = FALSE)
    } else {
      a <- c("-a", "--delete", sprintf("--exclude=%s/", exclude_dirs),
             shQuote(paste0(from, "/")), shQuote(paste0(to, "/")))
      code <- system2("rsync", a)
      if (code != 0) stop("FAIL-FAST: copying ", from, " to ", to, " failed (rsync code ", code, ").",
                          call. = FALSE)
    }
    invisible(TRUE)
  }

  # ---- pages where a ::: line reached the reader as text (relative paths; empty if none) ----------
  leaked_fences <- function(site) {
    pages <- list.files(site, pattern = "\\.html$", recursive = TRUE)
    hit <- vapply(pages, function(p) {
      any(grepl("<p>:::|:::</p>", readLines(file.path(site, p), warn = FALSE, encoding = "UTF-8")))
    }, logical(1))
    pages[hit]
  }

  # ---- files in the site that came from a folder that must stay out (empty if none) ---------------
  # Private notes, build records and archives sit in folders whose names start with "_". The site
  # itself has no such folder, so any file below one of them has got there by mistake
  stray_files <- function(site) {
    files <- list.files(site, recursive = TRUE, all.files = TRUE)
    files[grepl("(^|/)_[^/]*/", files)]
  }
  if (isTRUE(getOption("mip.render.check_only"))) {      # check the current docs/ and stop there
    site <- file.path(src, "docs")
    return(c(leaked_fences(site), stray_files(site)))
  }

  # ---- 1. sources -> build folder (not the rendered site, Quarto's cache, notes or old files) ---
  KEEP_OUT <- c("_private", "_design", "_archive")
  message("[render] mirroring sources to ", build)
  unlink(file.path(build, KEEP_OUT), recursive = TRUE)   # copies left there by earlier builds
  mirror(src, build, exclude_dirs = c("docs", ".quarto", ".git", KEEP_OUT))
  if (fresh) unlink(file.path(build, "_freeze"), recursive = TRUE)

  # ---- 2. render there --------------------------------------------------------------------------
  old <- setwd(build)
  on.exit(setwd(old), add = TRUE)
  message("[render] quarto render", if (fresh) " (fresh: every R chunk re-runs)" else "")
  code <- system2("quarto", "render")
  setwd(old)
  if (code != 0) {
    stop("FAIL-FAST: quarto render failed (exit code ", code, "). Nothing was copied back.",
         call. = FALSE)
  }

  # ---- 2b. a ::: box that did not open is printed as text: Quarto only warns, so stop here --------
  leaked <- leaked_fences(file.path(build, "docs"))
  if (length(leaked) > 0) {
    stop("FAIL-FAST: a ::: box was printed as text instead of becoming a box, on ",
         paste(leaked, collapse = ", "), ". Inside a numbered list, indent its ::: lines by three ",
         "spaces, not four. Nothing was copied back.", call. = FALSE)
  }

  # ---- 2c. nothing private may reach the site: stop here if anything did --------------------------
  strays <- stray_files(file.path(build, "docs"))
  if (length(strays) > 0) {
    stop("FAIL-FAST: the built site holds ", length(strays), " file(s) from a folder that must stay ",
         "out of it, such as ", strays[[1]], ". Check the resource patterns in _quarto.yml. Nothing ",
         "was copied back.", call. = FALSE)
  }

  # ---- 3. bring back the site, the frozen results and the generated data file -------------------
  mirror(file.path(build, "docs"), file.path(src, "docs"))
  if (dir.exists(file.path(build, "_freeze"))) {
    mirror(file.path(build, "_freeze"), file.path(src, "_freeze"))
  }
  file.copy(file.path(build, "90_support", "assets", "js", "course-data.js"),
            file.path(src, "90_support", "assets", "js", "course-data.js"), overwrite = TRUE)
  message("[render] done: ", file.path(src, "docs", "index.html"))
})
