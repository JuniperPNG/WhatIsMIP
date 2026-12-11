# =================================================================================================
# test_export_public.R — guard for 90_support/tools/export_public.R, which makes the public copy
# =================================================================================================
# USAGE   Rscript 90_support/tests/test_export_public.R
#         (from the course folder; a few seconds; needs Git)
# WHY     The course is written in a folder that also holds private notes and build records. A
#         mistake in the copying script would publish them, and what has once been public cannot be
#         called back. So the script is tried on a small made-up course: the private parts must stay
#         out, a personal name must stop it before anything is copied, and work done in the public
#         repository must survive it. Everything happens in tempdir(); nothing is left behind in the
#         course folder, and no real repository is touched
# =================================================================================================

source("90_support/tools/export_public.R")

fails    <- character(0)
n_checks <- 0L
check <- function(name, ok) {
  n_checks <<- n_checks + 1L
  if (!isTRUE(ok)) fails <<- c(fails, name)
}

# the message of an error, or "" when nothing went wrong
error_of <- function(expr) {
  tryCatch({
    capture.output(expr)
    ""
  }, error = conditionMessage)
}

# run something without its console messages, and keep them for a check
said  <- character(0)
quiet <- function(expr) {
  said <<- capture.output(value <- expr)
  invisible(value)
}

# ---- a small made-up course, with private parts in every place where the real one has them -------
work   <- file.path(tempdir(), "export_public_fixtures")
course <- file.path(work, "course")
repo   <- file.path(work, "public")
unlink(work, recursive = TRUE, force = TRUE)

put <- function(root, path, text) {
  full <- file.path(root, path)
  dir.create(dirname(full), recursive = TRUE, showWarnings = FALSE)
  writeLines(text, full)
}
get_text <- function(root, path) readLines(file.path(root, path), warn = FALSE)
in_git   <- function(...) {
  system2("git", c("-C", quoted(repo), ...), stdout = TRUE, stderr = TRUE)
}
commit_all <- function() {
  in_git("add", "-A")
  in_git("-c", "user.name=test", "-c", "user.email=test@example.invalid", "commit", "-q", "-m", "test")
  invisible(NULL)
}

README <- c(
  "# A small course",
  "",
  "| Path | What it holds |",
  "|---|---|",
  "| `index.qmd` | The first page |",
  "| `_design/` | The build record <!-- not public --> |",
  "",
  "## Publish it <!-- not public -->",
  "",
  "How the author publishes it.",
  "",
  "```",
  "# a comment inside code is no heading, so the section goes on",
  "```",
  "",
  "### A step",
  "",
  "Still part of the section.",
  "",
  "## What must stay true",
  "",
  "The last word.")
README_PUBLIC <- c(
  "# A small course",
  "",
  "| Path | What it holds |",
  "|---|---|",
  "| `index.qmd` | The first page |",
  "",
  "## What must stay true",
  "",
  "The last word.")

PUBLIC_FILES <- list(
  "_quarto.yml"                   = "project: website",
  "index.qmd"                     = "# First page",
  "README.md"                     = README,
  "LICENSE"                       = "Two licences",
  ".gitignore"                    = "_private/",
  ".nojekyll"                     = "",
  "docs/index.html"               = "<p>First page</p>",
  "docs/.nojekyll"                = "",
  "_freeze/index/html.json"       = "{}",
  "90_support/data/sim/plans.csv" = "site,1",
  "90_support/tools/draw.R"       = "1 + 1")
PRIVATE_FILES <- list(
  "_private/thesis.md"                      = "private",
  "_design/progress.md"                     = "build record",
  "_archive/draft.qmd"                      = "an old page",
  "90_support/data/sim/_archive/v1/old.csv" = "site,0",
  "docs/_private/leak.js"                   = "private",
  "90_support/tools/__pycache__/links.pyc"  = "compiled",
  "90_support/tools/server.key"             = "not a real key",
  ".quarto/cache.json"                      = "{}")
for (f in names(PUBLIC_FILES))  put(course, f, PUBLIC_FILES[[f]])
for (f in names(PRIVATE_FILES)) put(course, f, PRIVATE_FILES[[f]])

# the real rule for line ends, and a file with Windows line ends to try it on
invisible(file.copy(".gitattributes", file.path(course, ".gitattributes")))
writeBin(charToRaw("a\r\nb\r\n"), file.path(course, "90_support", "data", "windows.csv"))
EXPECTED <- sort(c(names(PUBLIC_FILES), ".gitattributes", "90_support/data/windows.csv"), method = "radix")

# ---- 1. what is public --------------------------------------------------------------------------
check("exactly the public files are listed", identical(public_files(course), EXPECTED))

put(course, "field-notes/day1.md", "sites I visited")
check("a folder nobody has sorted stops the script, by name",
      grepl("field-notes", error_of(public_files(course)), fixed = TRUE))
unlink(file.path(course, "field-notes"), recursive = TRUE)

unlink(file.path(course, "docs", ".nojekyll"))
check("a site without .nojekyll stops the script: GitHub would rebuild it in its own way",
      grepl("docs/.nojekyll", error_of(public_files(course)), fixed = TRUE))
put(course, "docs/.nojekyll", "")

# ---- 2. the public README -----------------------------------------------------------------------
check("marked rows and sections leave the README, the rest stays",
      identical(public_readme(README), README_PUBLIC))

# ---- 3. personal names --------------------------------------------------------------------------
# The examples are put together from pieces, so that this file does not trip the search itself
WORDS   <- "Someone Special"
here    <- quiet(personal_traces(course, EXPECTED, WORDS))
check("a clean course has no personal traces", nrow(here) == 0)

NAME <- "a name from this computer"
PATH <- "a path into somebody's user folder"
MAIL <- "a personal e-mail address"
examples <- rbind(
  c("made by SOMEONE SPECIAL", NAME),
  c("file/Someone%20Special/x", NAME),
  c("someone_special.csv", NAME),
  c(paste0("D:", "\\Users", "\\anna\\x.csv"), PATH),                # as on Windows
  c(paste0("D:", "\\\\Users", "\\\\anna\\\\x.csv"), PATH),            # the same inside R or JSON
  c(paste0("C:", "/Users", "/anna/x.csv"), PATH),
  c(paste0("anna.b", "@", "gmail", ".com"), MAIL))
for (i in seq_len(nrow(examples))) {
  put(course, "90_support/data/trace.csv", c("first line", examples[i, 1]))
  found <- personal_traces(course, "90_support/data/trace.csv", WORDS)
  check(paste("found by the right rule, with its line:", examples[i, 1]),
        nrow(found) == 1 && found$line == 2 && found$what == examples[i, 2])
}
put(course, "90_support/data/trace.csv", paste0("C:", "\\Users", "\\<name>\\x.csv"))
check("a path with a placeholder instead of a name is fine",
      nrow(personal_traces(course, "90_support/data/trace.csv", WORDS)) == 0)
put(course, "90_support/data/trace.csv", "someone specialised in trees")
check("a longer word is not mistaken for the name",
      nrow(personal_traces(course, "90_support/data/trace.csv", WORDS)) == 0)
unlink(file.path(course, "90_support", "data", "trace.csv"))

put(course, "90_support/data/Someone Special copy.csv", "1")
check("a name in a file's name is found",
      nrow(personal_traces(course, "90_support/data/Someone Special copy.csv", WORDS)) == 1)
unlink(file.path(course, "90_support", "data", "Someone Special copy.csv"))

saveRDS("anything", file.path(course, "90_support", "data", "packed.rds"))
check("a compressed file is reported, because it cannot be searched",
      grepl("compressed", personal_traces(course, "90_support/data/packed.rds", WORDS)$what))
unlink(file.path(course, "90_support", "data", "packed.rds"))

check("the name of this computer's user is among the words searched for",
      nchar(Sys.info()[["user"]]) < 4 || Sys.info()[["user"]] %in% personal_words(course))

# ---- 4. the folder to copy to -------------------------------------------------------------------
dir.create(repo)
check("a folder that is not a Git repository is refused",
      grepl("git init", error_of(export_public(course, repo, words = WORDS)), fixed = TRUE))
check("... and nothing was copied into it", length(list.files(repo, all.files = TRUE, no.. = TRUE)) == 0)

synced <- file.path(work, "My Dropbox", "public")
dir.create(file.path(synced, ".git"), recursive = TRUE)
check("a synced folder is refused",
      grepl("synced", error_of(export_public(course, synced, words = WORDS)), fixed = TRUE))

invisible(system2("git", c("init", "-q", "-b", "main", quoted(repo))))

# ---- 5. the first copy --------------------------------------------------------------------------
files_in <- function(root) {
  f <- list.files(root, recursive = TRUE, all.files = TRUE)
  sort(f[!startsWith(f, ".git/")], method = "radix")
}
same_as_course <- function(f) {
  identical(unname(tools::md5sum(file.path(repo, f))), unname(tools::md5sum(file.path(course, f))))
}

trial <- quiet(export_public(course, repo, dry_run = TRUE, words = WORDS))
check("a dry run lists the new files and copies none",
      setequal(trial$new, EXPECTED) && length(files_in(repo)) == 0)

put(course, "90_support/data/trace.csv", "made by Someone Special")
stopped <- error_of(export_public(course, repo, words = WORDS))
check("a personal name stops the copy, names the file, and nothing is copied",
      grepl("90_support/data/trace.csv", stopped, fixed = TRUE) && length(files_in(repo)) == 0)
unlink(file.path(course, "90_support", "data", "trace.csv"))

first <- quiet(export_public(course, repo, words = WORDS))
check("the first copy holds exactly the public files", identical(files_in(repo), EXPECTED))
check("... each equal to its source, the README apart",
      all(vapply(setdiff(EXPECTED, "README.md"), same_as_course, logical(1))))
check("... and the README is the public one", identical(get_text(repo, "README.md"), README_PUBLIC))
check("... and no marker is left in it", !any(grepl("not public", get_text(repo, "README.md"))))

again <- quiet(export_public(course, repo, words = WORDS))
check("a second run with nothing new changes nothing, committed or not",
      length(c(again$new, again$changed, again$removed)) == 0)

put(course, "90_support/tools/draw.R", "1 + 2")
redo <- quiet(export_public(course, repo, words = WORDS))
check("a copy that was not committed yet can be replaced by a better one",
      identical(redo$changed, "90_support/tools/draw.R") && same_as_course("90_support/tools/draw.R"))

commit_all()
stored <- in_git("ls-files", "--eol", "90_support/data/windows.csv")
check("Git keeps Windows line ends as they are", any(grepl("i/crlf", stored, fixed = TRUE)))

# ---- 6. bringing the copy up to date ------------------------------------------------------------
put(course, "index.qmd", "# First page, improved")
put(course, "90_support/data/new.csv", "site,2")
unlink(file.path(course, "90_support", "data", "sim", "plans.csv"))
unlink(file.path(course, "90_support", "data", "sim", "_archive"), recursive = TRUE)
put(repo, "docs/CNAME", "course.example.org")                  # a file that GitHub may add by itself
commit_all()
update <- quiet(export_public(course, repo, words = WORDS))
check("an update says what is new, changed and removed",
      identical(update$new, "90_support/data/new.csv") && identical(update$changed, "index.qmd") &&
        identical(update$removed, "90_support/data/sim/plans.csv"))
check("... and does it", same_as_course("index.qmd") && same_as_course("90_support/data/new.csv") &&
        !file.exists(file.path(repo, "90_support", "data", "sim", "plans.csv")))
check("... and clears the folder that became empty", !dir.exists(file.path(repo, "90_support", "data", "sim")))
check("a file that does not come from the course is left alone, and named",
      identical(get_text(repo, "docs/CNAME"), "course.example.org") && identical(update$kept, "docs/CNAME"))

# ---- 7. work in the repository is not overwritten -----------------------------------------------
commit_all()
put(repo, "index.qmd", "# First page, edited in the wrong folder")
put(course, "index.qmd", "# First page, improved again")
stopped <- error_of(export_public(course, repo, words = WORDS))
check("an edit in the repository that is not committed stops the copy, by name",
      grepl("index.qmd", stopped, fixed = TRUE))
check("... and is still there",
      identical(get_text(repo, "index.qmd"), "# First page, edited in the wrong folder"))

commit_all()
quiet(export_public(course, repo, words = WORDS))
check("once it is committed, Git remembers it and the course's version goes in",
      same_as_course("index.qmd"))

# ---- 8. the address that commits would show -----------------------------------------------------
invisible(in_git("config", "user.email", "anna@example.org"))
quiet(export_public(course, repo, words = WORDS))
check("an ordinary commit address is pointed out", any(grepl("no-reply", said)))
invisible(in_git("config", "user.email", "1+anna@users.noreply.github.com"))
quiet(export_public(course, repo, words = WORDS))
check("GitHub's no-reply address is not", !any(grepl("no-reply", said)))

# ---- result -------------------------------------------------------------------------------------
unlink(work, recursive = TRUE, force = TRUE)
if (length(fails) > 0) {
  cat(sprintf("FAILED %d of %d checks:\n", length(fails), n_checks))
  cat(paste0("  - ", fails), sep = "\n")
  quit(status = 1)
}
cat(sprintf("All %d checks passed: private parts stay out, and nothing is lost.\n", n_checks))
