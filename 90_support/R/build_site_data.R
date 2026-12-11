# =================================================================================================
# build_site_data.R — pre-render step: turn the YAML sources into the data the browser needs
# =================================================================================================
# ROLE     Quarto runs this before every render (see `pre-render` in _quarto.yml).
# INPUTS   90_support/data/modules.yml    parts and modules (the course registry)
#          90_support/data/glossary.yml   every glossary term, once
#          90_support/data/instances.yml  the tiny problems shared by the interactive figures and the
#                                         R chunks
#          90_support/data/methods.yml    the families of method and the chooser's rules of module C11
#          every .qmd file                scanned for glossary terms written as [text]{.g} or
#                                         [text]{.g k="key"}
# OUTPUT   90_support/assets/js/course-data.js   GENERATED: do not edit by hand
# FAILS    (on purpose) when a page uses a glossary term that is not in
#          90_support/data/glossary.yml, or when two glossary entries claim the same word. Fix the
#          YAML, then render again.
# =================================================================================================

suppressPackageStartupMessages({
  library(yaml)
  library(jsonlite)
})

root <- Sys.getenv("QUARTO_PROJECT_DIR", unset = getwd())
path <- function(...) file.path(root, ...)

norm_term <- function(x) tolower(trimws(gsub("\\s+", " ", x)))

# ==== 1. read the sources ========================================================================

# YAML treats a bare y or n as TRUE or FALSE. Our instances have a variable called y, so keep it.
yaml_keep_yn <- list("bool#yes" = function(x) if (x %in% c("y", "Y")) x else TRUE,
                         "bool#no"  = function(x) if (x %in% c("n", "N")) x else FALSE)

registry  <- yaml::read_yaml(path("90_support", "data", "modules.yml"))
glossary  <- yaml::read_yaml(path("90_support", "data", "glossary.yml"))
instances <- yaml::read_yaml(path("90_support", "data", "instances.yml"), handlers = yaml_keep_yn)
methods   <- yaml::read_yaml(path("90_support", "data", "methods.yml"))

# methods.yml: every rule and trigger must name a real question and one of its answers
answers_of <- setNames(lapply(methods$questions, function(q) vapply(q$options, function(o) o$value, "")),
                       vapply(methods$questions, function(q) q$id, ""))
check_when <- function(when, where) {
  for (q in names(when)) {
    if (!q %in% names(answers_of) || !when[[q]] %in% answers_of[[q]]) {
      stop("FAIL-FAST: 90_support/data/methods.yml ", where, " uses ", q, " = ", when[[q]],
           ", which is not a question and answer of the chooser.", call. = FALSE)
    }
  }
}
for (r in methods$standing) check_when(r$when, "standing")
for (f in methods$families) for (tr in f$triggers) check_when(tr$when, paste("family", f$key))

# ==== 2. glossary: build the word -> key lookup, refusing duplicates =============================

lookup <- character(0)
for (entry in glossary) {
  words <- unique(c(entry$key, norm_term(entry$term), norm_term(unlist(entry$aliases))))
  clash <- intersect(words, names(lookup))
  if (length(clash) > 0) {
    stop("FAIL-FAST: glossary word '", clash[1], "' is claimed by both '", lookup[[clash[1]]],
         "' and '", entry$key, "'. Edit 90_support/data/glossary.yml.", call. = FALSE)
  }
  lookup[words] <- entry$key
}

# ==== 3. check every glossary term used on a page exists =========================================

qmd_rel <- list.files(root, pattern = "\\.qmd$", recursive = TRUE, full.names = FALSE)
qmd_rel <- qmd_rel[!grepl("(^|/)(_|\\.)", qmd_rel) & !grepl("^docs/", qmd_rel)]

term_pattern <- "\\[([^\\]\\[]+)\\]\\{\\.g(?:\\s+k=\"([^\"]+)\")?\\s*\\}"
problems <- character(0)
for (rel in qmd_rel) {
  txt <- paste(readLines(path(rel), warn = FALSE, encoding = "UTF-8"), collapse = "\n")
  hits <- regmatches(txt, gregexpr(term_pattern, txt, perl = TRUE))[[1]]
  for (h in hits) {
    parts <- regmatches(h, regexec(term_pattern, h, perl = TRUE))[[1]]
    wanted <- if (nzchar(parts[3])) parts[3] else norm_term(parts[2])
    if (!wanted %in% names(lookup)) {
      problems <- c(problems, sprintf("  %s uses '%s', which is not in 90_support/data/glossary.yml", rel, wanted))
    }
  }
}
if (length(problems) > 0) {
  stop("FAIL-FAST: glossary terms used on a page but never defined:\n",
       paste(unique(problems), collapse = "\n"), call. = FALSE)
}

# ==== 4. write the browser data file =============================================================

glossary_out <- lapply(glossary, function(e) {
  list(term = e$term, plain = e$plain, more = e$more, category = e$category, first = e$first, link = e$link)
})
names(glossary_out) <- vapply(glossary, function(e) e$key, character(1))

payload <- list(
  parts     = registry$parts,
  modules   = registry$modules,
  glossary  = glossary_out,
  lookup    = as.list(lookup),
  instances = instances,
  methods   = methods
)

js <- paste0(
  "/* GENERATED by 90_support/R/build_site_data.R from 90_support/data/*.yml. Do not edit by hand. */\n",
  "window.MIP_DATA = ",
  jsonlite::toJSON(payload, auto_unbox = TRUE, digits = NA, null = "null", pretty = TRUE),
  ";\n"
)

out_file <- path("90_support", "assets", "js", "course-data.js")
dir.create(dirname(out_file), recursive = TRUE, showWarnings = FALSE)
old <- if (file.exists(out_file)) paste(readLines(out_file, warn = FALSE, encoding = "UTF-8"), collapse = "\n") else ""
if (!identical(sub("\n$", "", js), old)) {
  con <- file(out_file, open = "wb", encoding = "UTF-8")
  writeLines(js, con, sep = "", useBytes = TRUE)
  close(con)
}

message(sprintf("[site data] %d modules, %d glossary terms, %d instances -> 90_support/assets/js/course-data.js",
                length(registry$modules), length(glossary), length(instances)))
