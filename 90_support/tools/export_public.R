# =================================================================================================
# export_public.R — copy the public part of the course into the folder of its public repository
# =================================================================================================
# AIM      Publish the course without its private notes. The course is written in a folder that also
#          holds notes on unpublished work and the records of how it was built. This script copies
#          everything else into a separate Git repository, outside Dropbox, and keeps that copy up
#          to date after each change
# CONTEXT  Only the author needs it. Readers work with the repository itself. What has once been
#          public cannot be called back, so the script stops whenever it is unsure
#
# WORKFLOW
#   1. list the public files; stop at a file or folder at the top level that nobody has sorted yet
#   2. make the public README: lines marked as not public go, and a marked heading takes its whole
#      section along
#   3. search every file, and every file's name, for traces of a person or a computer; stop if one
#      is found
#   4. stop if the repository holds an edit that is not committed and would be overwritten
#   5. remove what the course no longer has, copy what is new or changed, compare every file with
#      its source
#
# INPUTS   the course folder (the working directory)
# OUTPUTS  the files in the repository folder, and a record of them in its .git/export_public.csv,
#          which is never published. The record is how a later run knows which files are its own:
#          it removes only those
#
# RUN      Rscript 90_support/tools/export_public.R <repository folder> --dry-run   says what would
#                                                                                   change
#          Rscript 90_support/tools/export_public.R <repository folder>             does it
#          The folder must be a Git repository already: git init -b main <repository folder>
# READ     New, changed and removed files are listed by name: look at the new ones, because they
#          are about to become public. The script commits nothing and sends nothing anywhere
# TEST     Rscript 90_support/tests/test_export_public.R
# =================================================================================================

# ---- settings -----------------------------------------------------------------------------------

# Every file and folder at the top level is in one of these two lists. A new one stops the script
# until it is added to one of them, so that nothing becomes public because nobody thought about it
PUBLIC <- c("01_orientation", "02_theory", "03_practice", "04_labs", "05_pipelines", "06_shelf",
            "90_support",
            "docs", "_freeze",
            "_quarto.yml", "index.qmd",
            "README.md", "LICENSE", ".gitignore", ".gitattributes", ".nojekyll")
LEFT_OUT <- c("_private", "_design", "_archive", "_HOW-TO.md",
              ".quarto", ".Rproj.user", ".Rhistory", ".RData", ".Renviron", ".env")

# Below the top level, a folder whose name starts with "_" or "." stays out: old versions, private
# notes, Python's compiled copies. So do files of these kinds, wherever they are
HIDDEN_FOLDER <- "^[_.]."
NEVER_PUBLIC  <- paste0("^(\\.Renviron|\\.env|\\.Rhistory|\\.RData|\\.DS_Store|Thumbs\\.db|desktop\\.ini)$",
                        "|\\.(pem|key|lic|pyc|Rproj|quarto_ipynb)$")

# Without these the site cannot be served, or not as it was built: .nojekyll tells GitHub to leave
# the files as they are
ESSENTIAL <- c("README.md", "LICENSE", "docs/index.html", "docs/.nojekyll")

# The mark in README.md for a line, or a whole section, that concerns the author only
NOT_PUBLIC <- "<!-- not public -->"

# Traces that do not depend on the computer this runs on. The patterns ignore capital letters
TRACES <- c(
  "a path into somebody's user folder" =
    "[a-z]:(?:[\\\\/]|%5c|%2f)+users(?:[\\\\/]|%5c|%2f)+[^\\\\/<%$\\s\"']",
  "a personal e-mail address" =
    "[a-z0-9._%+-]@(?:gmail|googlemail|outlook|hotmail|yahoo|icloud|proton)\\.")

# Folder names that say nothing about a person
COMMON_FOLDERS <- c("users", "home", "documents", "desktop", "downloads", "appdata", "local", "roaming",
                    "temp", "dropbox", "onedrive", "projects", "github")

# The first bytes of gzip (also R's .rds and .RData), zip (also .xlsx and .docx), bzip2 and xz files
COMPRESSED <- list(as.raw(c(0x1f, 0x8b)),
                   as.raw(c(0x50, 0x4b, 0x03, 0x04)),
                   charToRaw("BZh"),
                   as.raw(c(0xfd, 0x37, 0x7a, 0x58, 0x5a)))

SYNCED <- "dropbox|onedrive|google drive|icloud"
RECORD <- file.path(".git", "export_public.csv")


# ---- small helpers ------------------------------------------------------------------------------

halt <- function(...) stop("FAIL-FAST: ", ..., call. = FALSE)

quoted <- function(x) shQuote(x, type = if (.Platform$OS.type == "windows") "cmd" else "sh")

# checksums under the names the files have in the course; NA where a file does not exist
md5_of <- function(root, files, paths = file.path(root, files)) {
  setNames(unname(tools::md5sum(paths)), files)
}

git_lines <- function(target, ...) {
  suppressWarnings(system2("git", c("-C", quoted(target), ...), stdout = TRUE, stderr = FALSE))
}


# ---- 1. which files are public -------------------------------------------------------------------

public_files <- function(course) {
  top     <- list.files(course, all.files = TRUE, no.. = TRUE)
  unknown <- setdiff(top, c(PUBLIC, LEFT_OUT))
  if (length(unknown) > 0) {
    halt("nobody has decided yet whether this is public: ", paste(unknown, collapse = ", "),
         ". Add it to PUBLIC or to LEFT_OUT at the top of 90_support/tools/export_public.R.")
  }
  top     <- intersect(top, PUBLIC)
  folders <- top[dir.exists(file.path(course, top))]
  inside  <- lapply(folders, function(folder) {
    file.path(folder, list.files(file.path(course, folder), recursive = TRUE, all.files = TRUE))
  })
  files  <- c(setdiff(top, folders), unlist(inside))
  hidden <- vapply(strsplit(dirname(files), "/", fixed = TRUE),
                   function(folder) any(grepl(HIDDEN_FOLDER, folder[-1])), logical(1))
  files  <- files[!hidden & !grepl(NEVER_PUBLIC, basename(files))]

  missing <- setdiff(ESSENTIAL, files)
  if (length(missing) > 0) halt("the course folder has no ", paste(missing, collapse = ", "), ".")
  sort(files, method = "radix")
}


# ---- 2. the public README ------------------------------------------------------------------------

public_readme <- function(lines) {
  marked  <- grepl(NOT_PUBLIC, lines, fixed = TRUE)
  in_code <- cumsum(grepl("^\\s*```", lines)) %% 2 == 1          # a "#" in there is no heading
  level   <- ifelse(grepl("^#+ ", lines) & !in_code, nchar(sub("^(#+) .*", "\\1", lines)), 0L)
  keep    <- !marked
  for (i in which(marked & level > 0)) {
    after <- which(level > 0 & level <= level[[i]] & seq_along(lines) > i)
    last  <- if (length(after) > 0) after[[1]] - 1L else length(lines)
    keep[i:last] <- FALSE
  }
  lines[keep]
}


# ---- 3. traces of a person or a computer ---------------------------------------------------------

# the user, the computer, and the folders above the course: read here, never written into a file
personal_words <- function(course) {
  above <- strsplit(dirname(normalizePath(course, winslash = "/")), "/", fixed = TRUE)[[1]]
  words <- unique(c(Sys.info()[["user"]], Sys.info()[["nodename"]], above))
  words[nchar(words) >= 4 & !tolower(words) %in% COMMON_FOLDERS]
}

# the word on its own, also where a web address or a file name has replaced its spaces
word_pattern <- function(words) {
  literal <- gsub("([][{}()+*^$|\\\\?.-])", "\\\\\\1", words)
  spaced  <- gsub(" ", "(?:[ _+-]|%20)*", literal, fixed = TRUE)
  paste0("(?<![a-z])", spaced, "(?![a-z])")
}

is_compressed <- function(bytes) {
  any(vapply(COMPRESSED, function(start) identical(bytes[seq_along(start)], start), logical(1)))
}

# One row per trace: the file, the line (0 when the trace is in the file's own name) and what it is.
# Pictures and fonts are searched as they are, without unpacking what is inside them
personal_traces <- function(course, files, words, paths = file.path(course, files)) {
  rules <- c(setNames(word_pattern(words), rep("a name from this computer", length(words))), TRACES)
  found <- list()
  note  <- function(file, line, what) {
    found[[length(found) + 1L]] <<- data.frame(file = file, line = line, what = what)
  }
  for (i in seq_along(files)) {
    bytes <- readBin(paths[[i]], "raw", file.size(paths[[i]]))
    if (is_compressed(bytes)) {
      note(files[[i]], NA_integer_, "a compressed file, which cannot be searched")
      next
    }
    # dropping the zero bytes also turns two-byte text, as some Windows programs write it, readable
    bytes    <- c(charToRaw(files[[i]]), as.raw(10), bytes[bytes != as.raw(0)])
    text     <- rawToChar(bytes)
    line_end <- which(bytes == as.raw(10))
    for (r in seq_along(rules)) {
      at <- gregexpr(rules[[r]], text, perl = TRUE, ignore.case = TRUE, useBytes = TRUE)[[1]]
      if (at[[1]] > 0) note(files[[i]], findInterval(as.integer(at), line_end), names(rules)[[r]])
    }
  }
  if (length(found) == 0) {
    return(data.frame(file = character(0), line = integer(0), what = character(0)))
  }
  do.call(rbind, found)
}


# ---- 4. the repository --------------------------------------------------------------------------

check_repository <- function(target) {
  if (grepl(SYNCED, target, ignore.case = TRUE)) {
    halt(target, " looks like a synced folder. Syncing can damage a Git repository: choose another place.")
  }
  if (!nzchar(Sys.which("git"))) halt("the `git` command was not found on the PATH.")
  if (!dir.exists(file.path(target, ".git"))) {
    halt(target, " is not a Git repository yet. Make it one first:  git init -b main \"", target, "\"")
  }
}

# the files in the repository that differ from its last commit
uncommitted <- function(target) {
  out <- git_lines(target, "-c", "core.quotepath=off", "status", "--porcelain", "--untracked-files=all",
                   "--no-renames")
  if (!is.null(attr(out, "status"))) halt("Git could not read the repository in ", target, ".")
  gsub("^\"|\"$", "", substring(out, 4))                        # names with spaces come in quotes
}

# what the last run left in the repository
read_record <- function(target) {
  path <- file.path(target, RECORD)
  if (!file.exists(path)) return(setNames(character(0), character(0)))
  record <- read.csv(path, colClasses = "character")
  setNames(record$md5, record$path)
}


# ---- 5. the copy ---------------------------------------------------------------------------------

export_public <- function(course, target, dry_run = FALSE, words = personal_words(course)) {
  say  <- function(...) cat("[export] ", ..., "\n", sep = "")
  show <- function(label, files, most = 20L) {
    if (length(files) == 0) return(invisible(NULL))
    say(label, ": ", length(files))
    cat(paste0("           ", head(files, most)), sep = "\n")
    if (length(files) > most) cat("           ... and ", length(files) - most, " more\n", sep = "")
  }

  course <- normalizePath(course, winslash = "/")
  target <- normalizePath(target, winslash = "/", mustWork = FALSE)
  check_repository(target)
  files <- public_files(course)
  paths <- file.path(course, files)
  say(length(files), " public files in the course folder")

  # ---- the README is the one file that differs from the course's own ------------------------------
  readme <- tempfile(fileext = ".md")
  on.exit(unlink(readme), add = TRUE)
  own    <- files == "README.md"
  lines  <- public_readme(readLines(paths[own], encoding = "UTF-8", warn = FALSE))
  con    <- file(readme, open = "wb")                           # "wb": plain line ends on any system
  writeLines(enc2utf8(lines), con, sep = "\n", useBytes = TRUE)
  close(con)
  paths[own] <- readme

  found <- personal_traces(course, files, words, paths)
  if (nrow(found) > 0) {
    where <- sprintf("  %s, line %s: %s", found$file, found$line, found$what)
    halt("traces of a person or a computer. Nothing was copied.\n",
         paste(head(unique(where), 20), collapse = "\n"))
  }
  say("no personal names, user folders or private e-mail addresses in them")

  # ---- compare -----------------------------------------------------------------------------------
  wanted  <- md5_of(course, files, paths)
  present <- md5_of(target, files)
  record  <- read_record(target)
  gone    <- setdiff(names(record), files)
  gone    <- gone[file.exists(file.path(target, gone))]
  new     <- files[is.na(present)]
  changed <- files[!is.na(present) & present != wanted]
  here    <- list.files(target, recursive = TRUE, all.files = TRUE)
  kept    <- setdiff(here[!startsWith(here, ".git/")], c(files, gone))

  # an edit in the repository that is not committed exists nowhere else: never overwrite it
  open   <- intersect(c(changed, gone), uncommitted(target))
  edited <- open[is.na(record[open]) | md5_of(target, open) != record[open]]
  if (length(edited) > 0) {
    halt("edited in the repository and not committed: ", paste(head(edited, 20), collapse = ", "),
         ". Make the change in the course folder, or commit it. Nothing was copied.")
  }

  result <- list(new = new, changed = changed, removed = gone, kept = kept)
  verb   <- if (dry_run) "would be " else ""
  show(paste0(verb, "new in the repository"), new)
  show(paste0(verb, "changed"), changed)
  show(paste0(verb, "removed, because the course no longer has it"), gone)
  show("left alone, because it does not come from the course", kept)
  if (length(c(new, changed, gone)) == 0) say("the repository already holds the course as it is now")
  if (dry_run) {
    say("dry run: nothing was copied or removed")
    return(invisible(result))
  }

  # ---- remove, then copy: on Windows, removing a.qmd would also remove a newly copied A.qmd --------
  file.remove(file.path(target, gone))
  for (folder in unique(dirname(gone))) {
    while (folder != "." && length(list.files(file.path(target, folder), all.files = TRUE, no.. = TRUE)) == 0) {
      unlink(file.path(target, folder), recursive = TRUE)
      folder <- dirname(folder)
    }
  }
  present <- md5_of(target, files)
  todo    <- which(is.na(present) | present != wanted)
  for (folder in unique(dirname(files[todo]))) {
    dir.create(file.path(target, folder), recursive = TRUE, showWarnings = FALSE)
  }
  file.copy(paths[todo], file.path(target, files[todo]), overwrite = TRUE)

  # ---- compare again: every file, and its name letter by letter -----------------------------------
  if (!identical(md5_of(target, files), wanted)) halt("a file in the repository differs from its source.")
  misspelt <- setdiff(files, list.files(target, recursive = TRUE, all.files = TRUE))
  if (length(misspelt) > 0) {
    halt("capital letters differ in the repository: ", paste(misspelt, collapse = ", "),
         ". Rename it there with git mv.")
  }
  write.csv(data.frame(path = files, md5 = unname(wanted)), file.path(target, RECORD), row.names = FALSE)
  say("every file in the repository equals its source")

  if (!any(grepl("noreply", git_lines(target, "config", "user.email"), fixed = TRUE))) {
    say("NOTE: commits made there would show an ordinary e-mail address. Set GitHub's no-reply ",
        "address first, with git config user.email")
  }
  say("nothing is committed or sent: look at the list above, then run git add -A and git commit in ",
      target)
  invisible(result)
}


# ---- run from a terminal (not when the test reads this file) --------------------------------------

if (sys.nframe() == 0L) {
  args    <- commandArgs(trailingOnly = TRUE)
  dry_run <- "--dry-run" %in% args
  target  <- setdiff(args, "--dry-run")
  if (length(target) != 1 || startsWith(target[[1]], "--") || !file.exists("_quarto.yml")) {
    cat("Usage, from the course folder: Rscript 90_support/tools/export_public.R <repository folder> [--dry-run]\n")
    quit(status = 2)
  }
  export_public(getwd(), target, dry_run)
}
