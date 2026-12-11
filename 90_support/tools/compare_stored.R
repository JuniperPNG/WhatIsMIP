# =================================================================================================
# compare_stored.R — compare the stored results of two folders, file by file
# =================================================================================================
# AIM      After the solver (HiGHS) is upgraded, every script that writes a stored result is rerun.
#          This tool tells a real change in a stored result from a harmless one: the same number
#          written two ways (0 and -0, 3 and 3.0) or a different key order in a JSON object must not
#          raise a false alarm, and a real change is reported at its place
# CONTEXT  Stored results are the JSON and CSV files in 90_support/data/sim/ and
#          90_support/tests/expected.json. Pages report numbers from them, so a difference that is
#          not understood stops the upgrade
# RULES    .json  read with jsonlite (simplifyVector = FALSE); objects are compared by name in any
#                 order, arrays by position and length; numbers are equal when
#                 abs(a - b) <= tol * max(1, abs(a), abs(b)); strings, logicals and nulls must be
#                 identical
#          .csv   same names and rows; numeric columns within the tolerance, other columns identical
#          other  identical MD5 checksum
# USAGE    from R:       source("90_support/tools/compare_stored.R")
#          (defines the functions, runs nothing)
#            compare_value(a, b, tol = 1e-6, path = "")
#            compare_file(a_file, b_file, tol = 1e-6)
#            compare_stored(a_dir, b_dir, files = NULL, tol = 1e-6)
#          from a terminal:
#            Rscript 90_support/tools/compare_stored.R <a_dir> <b_dir> [--files f1,f2] [--tol 1e-6]
# OUTPUT   compare_value  "" when equal, else the path of the first difference and ": a vs b"
#          compare_file   list(status = "same" | "differs", where = text)
#          compare_stored data.frame(file, status, where); status is same, differs, missing in a or
#                         missing in b. By default every file under either folder, except paths that
#                         contain _archive/
#          terminal       the table, then exit status 0 when at least one file was compared and every file is the same, else 1
# =================================================================================================


# ---- 1. one value, recursively ------------------------------------------------------------------

# short text for a value inside a message
describe_value <- function(x) {
  if (is.null(x)) return("null")
  if (is.list(x)) return(sprintf("%s of %d", if (is.null(names(x))) "array" else "object", length(x)))
  paste0(format(x, digits = 15), collapse = ",")
}

# elementwise equality of numbers: missing values match missing values, equal values (including
# infinities of the same sign) match first, and only finite values use the tolerance, because
# Inf - Inf is NaN and would otherwise stop the comparison
numbers_equal <- function(a, b, tol) {
  both_missing <- is.na(a) & is.na(b)
  exact <- !is.na(a) & !is.na(b) & a == b
  close <- is.finite(a) & is.finite(b) & abs(a - b) <= tol * pmax(1, abs(a), abs(b))
  both_missing | exact | (!is.na(close) & close)
}

compare_value <- function(a, b, tol = 1e-6, path = "") {
  differ <- function(text = sprintf("%s vs %s", describe_value(a), describe_value(b))) {
    paste0(path, ": ", text)
  }

  # lists are JSON objects (named) or arrays (unnamed)
  if (is.list(a) || is.list(b)) {
    if (!(is.list(a) && is.list(b))) return(differ())
    a_is_object <- !is.null(names(a))
    b_is_object <- !is.null(names(b))
    if (a_is_object != b_is_object) return(differ())

    if (a_is_object) {
      only_a <- setdiff(names(a), names(b))
      only_b <- setdiff(names(b), names(a))
      if (length(only_a) > 0) return(differ(sprintf("key '%s' only in a", only_a[1])))
      if (length(only_b) > 0) return(differ(sprintf("key '%s' only in b", only_b[1])))
      for (key in names(a)) {
        child_path <- if (nzchar(path)) paste0(path, "$", key) else key
        found <- compare_value(a[[key]], b[[key]], tol, child_path)
        if (nzchar(found)) return(found)
      }
      return("")
    }

    if (length(a) != length(b)) return(differ(sprintf("length %d vs %d", length(a), length(b))))
    for (i in seq_along(a)) {
      found <- compare_value(a[[i]], b[[i]], tol, paste0(path, "[[", i, "]]"))
      if (nzchar(found)) return(found)
    }
    return("")
  }

  # numbers: relative tolerance, with an absolute floor of 1 so that values near 0 are not too strict
  if (is.numeric(a) && is.numeric(b)) {
    if (length(a) != length(b)) return(differ())
    if (!all(numbers_equal(a, b, tol))) return(differ())
    return("")
  }

  # strings, logicals and nulls must be identical
  if (!identical(a, b)) return(differ())
  ""
}


# ---- 2. one file --------------------------------------------------------------------------------

compare_csv <- function(a_file, b_file, tol) {
  read_one <- function(file) utils::read.csv(file, stringsAsFactors = FALSE, check.names = FALSE)
  a <- read_one(a_file)
  b <- read_one(b_file)

  if (!identical(names(a), names(b))) return("column names differ")
  if (nrow(a) != nrow(b)) return(sprintf("row count %d vs %d", nrow(a), nrow(b)))

  for (row in seq_len(nrow(a))) {
    for (column in names(a)) {
      cell_a <- a[[column]][row]
      cell_b <- b[[column]][row]
      if (is.numeric(cell_a) && is.numeric(cell_b)) {
        same <- numbers_equal(cell_a, cell_b, tol)
      } else {
        same <- identical(as.character(cell_a), as.character(cell_b))
      }
      if (!same) return(sprintf("row %d, column %s", row, column))
    }
  }
  ""
}

compare_file <- function(a_file, b_file, tol = 1e-6) {
  extension <- tolower(tools::file_ext(a_file))

  where <- tryCatch({
    if (extension == "json") {
      read_one <- function(file) jsonlite::fromJSON(file, simplifyVector = FALSE)
      compare_value(read_one(a_file), read_one(b_file), tol)
    } else if (extension == "csv") {
      compare_csv(a_file, b_file, tol)
    } else {
      if (identical(unname(tools::md5sum(a_file)), unname(tools::md5sum(b_file)))) "" else "checksums differ"
    }
  }, error = function(e) paste("could not be read:", conditionMessage(e)))

  list(status = if (nzchar(where)) "differs" else "same", where = where)
}


# ---- 3. two folders -----------------------------------------------------------------------------

compare_stored <- function(a_dir, b_dir, files = NULL, tol = 1e-6) {
  # list.files() on a missing folder returns nothing silently, which would read as a pass
  for (dir in c(a_dir, b_dir)) {
    if (!dir.exists(dir)) stop("FAIL-FAST: the folder does not exist: ", dir, call. = FALSE)
  }
  if (is.null(files)) {
    list_one <- function(dir) list.files(dir, recursive = TRUE, all.files = TRUE, no.. = TRUE)
    files <- sort(unique(c(list_one(a_dir), list_one(b_dir))))
    files <- files[!grepl("_archive/", files, fixed = TRUE)]
  }

  status <- character(length(files))
  where  <- character(length(files))
  for (i in seq_along(files)) {
    a_file <- file.path(a_dir, files[i])
    b_file <- file.path(b_dir, files[i])
    if (!file.exists(a_file)) {
      status[i] <- "missing in a"
    } else if (!file.exists(b_file)) {
      status[i] <- "missing in b"
    } else {
      result    <- compare_file(a_file, b_file, tol)
      status[i] <- result$status
      where[i]  <- result$where
    }
  }

  data.frame(file = files, status = status, where = where, stringsAsFactors = FALSE)
}


# ---- 4. run from a terminal (not when sourced) --------------------------------------------------

if (sys.nframe() == 0L) {
  args <- commandArgs(trailingOnly = TRUE)

  option_value <- function(flag) {
    at <- match(flag, args)
    if (is.na(at)) return(NULL)
    if (at == length(args)) stop("FAIL-FAST: ", flag, " needs a value.", call. = FALSE)
    args[at + 1L]
  }

  files_text <- option_value("--files")
  tol_text   <- option_value("--tol")
  positional <- args[!(args %in% c("--files", "--tol", files_text, tol_text))]
  if (length(positional) != 2L) {
    stop("FAIL-FAST: usage: Rscript 90_support/tools/compare_stored.R <a_dir> <b_dir> [--files f1,f2] [--tol 1e-6]",
         call. = FALSE)
  }

  files <- if (is.null(files_text)) NULL else strsplit(files_text, ",", fixed = TRUE)[[1]]
  tol   <- if (is.null(tol_text)) 1e-6 else as.numeric(tol_text)

  result <- compare_stored(positional[1], positional[2], files = files, tol = tol)
  print(result, row.names = FALSE, right = FALSE)
  cat(sprintf("\n%d of %d files are the same\n", sum(result$status == "same"), nrow(result)))
  # zero files compared is a failure: nothing was checked
  quit(status = if (nrow(result) > 0L && all(result$status == "same")) 0L else 1L)
}
