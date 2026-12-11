# =================================================================================================
# test_compare_stored.R — guard for 90_support/tools/compare_stored.R, the comparison of stored results
# =================================================================================================
# USAGE   Rscript 90_support/tests/test_compare_stored.R        (from the course folder; a few seconds)
# WHY     After the solver is upgraded, every script that writes a stored result (JSON and CSV
#         files in 90_support/data/sim/ and 90_support/tests/expected.json) is rerun and its new
#         file is compared with the stored one. A false alarm costs a day of checking, a missed
#         difference costs a wrong finding, so the comparison itself is tested: the same number
#         written two ways (0 and -0, 3 and 3.0, a different key order) must count as the same, and
#         a real change must be reported at its place. The fixtures are written to tempdir() and
#         nothing is left in the course folder
# =================================================================================================

source("90_support/tools/compare_stored.R")

fails  <- character(0)
n_checks <- 0L
check <- function(name, ok) {
  n_checks <<- n_checks + 1L
  if (!isTRUE(ok)) fails <<- c(fails, name)
}

work <- file.path(tempdir(), "compare_stored_fixtures")
dir.create(work, showWarnings = FALSE, recursive = TRUE)

# one small file per call; the text is written exactly as given so that "-0" and "3.0" survive
write_text <- function(name, text) {
  path <- file.path(work, name)
  writeLines(text, path)
  path
}

# ---- 1. JSON ------------------------------------------------------------------------------------
json_a <- write_text("a1.json", "{\"cases\":[{\"rp\":163.1,\"plan\":\"keep\"}]}")
json_b <- write_text("b1.json", "{\"cases\":[{\"rp\":163.1,\"plan\":\"keep\"}]}")
check("identical JSON files are the same", compare_file(json_a, json_b)$status == "same")

near_a <- write_text("a2.json", "{\"cases\":[{\"rp\":163.1}]}")
near_b <- write_text("b2.json", sprintf("{\"cases\":[{\"rp\":%.12f}]}", 163.1 * (1 + 1e-9)))
check("a number 1e-9 apart (relative) is the same", compare_file(near_a, near_b)$status == "same")

far_a <- write_text("a3.json", "{\"cases\":[{\"rp\":163.1}]}")
far_b <- write_text("b3.json", "{\"cases\":[{\"rp\":163.3}]}")
far   <- compare_file(far_a, far_b)
check("a number 1e-3 apart differs, at its path",
      far$status == "differs" && startsWith(far$where, "cases[[1]]$rp"))

zero_a <- write_text("a4.json", "{\"u\":0,\"v\":3}")
zero_b <- write_text("b4.json", "{\"u\":-0,\"v\":3.0}")
check("0 and -0, and 3 and 3.0, are the same", compare_file(zero_a, zero_b)$status == "same")

str_a <- write_text("a5.json", "{\"plan\":[\"keep\",\"shade\"]}")
str_b <- write_text("b5.json", "{\"plan\":[\"keep\",\"forest\"]}")
str_d <- compare_file(str_a, str_b)
check("a changed string differs, at its place",
      str_d$status == "differs" && startsWith(str_d$where, "plan[[2]]"))

len_a <- write_text("a6.json", "{\"x\":[1,2,3]}")
len_b <- write_text("b6.json", "{\"x\":[1,2]}")
len_d <- compare_file(len_a, len_b)
check("an array of another length differs",
      len_d$status == "differs" && startsWith(len_d$where, "x"))

key_a <- write_text("a7.json", "{\"a\":1,\"b\":2}")
key_b <- write_text("b7.json", "{\"b\":2,\"a\":1}")
check("the order of an object's keys does not matter", compare_file(key_a, key_b)$status == "same")

# ---- 2. CSV -------------------------------------------------------------------------------------
csv_a <- write_text("a8.csv", c("plan,cost", "keep,10", "shade,20.5"))
csv_b <- write_text("b8.csv", c("plan,cost", "keep,10.0000000001", "shade,20.5"))
csv_c <- write_text("c8.csv", c("plan,cost", "keep,10", "forest,20.5"))
csv_same <- compare_file(csv_a, csv_b)
csv_diff <- compare_file(csv_a, csv_c)
check("CSV numbers within the tolerance are the same, a changed cell differs at its row and column",
      csv_same$status == "same" && csv_diff$status == "differs" &&
        identical(csv_diff$where, "row 2, column plan"))

# ---- 3. folders and other files -----------------------------------------------------------------
dir_a <- file.path(tempdir(), "compare_dir_a")
dir_b <- file.path(tempdir(), "compare_dir_b")
dir.create(dir_a, showWarnings = FALSE)
dir.create(dir_b, showWarnings = FALSE)
writeLines("{\"x\":1}", file.path(dir_a, "only_in_a.json"))
writeLines("{\"x\":1}", file.path(dir_a, "both.json"))
writeLines("{\"x\":1}", file.path(dir_b, "both.json"))
table_ab <- compare_stored(dir_a, dir_b)
check("a file in one folder only is reported missing",
      identical(table_ab$status[table_ab$file == "only_in_a.json"], "missing in b") &&
        identical(table_ab$status[table_ab$file == "both.json"], "same"))

txt_a <- write_text("a9.txt", "one line")
txt_b <- write_text("b9.txt", "one line")
txt_c <- write_text("c9.txt", "another line")
check("other files are compared byte for byte",
      compare_file(txt_a, txt_b)$status == "same" && compare_file(txt_a, txt_c)$status == "differs")

# ---- 4. infinities, missing folders -------------------------------------------------------------
check("Inf and NaN on both sides are the same, Inf against -Inf or a number differs (values)",
      compare_value(Inf, Inf) == "" && compare_value(-Inf, -Inf) == "" && compare_value(NaN, NaN) == "" &&
        nzchar(compare_value(Inf, -Inf)) && nzchar(compare_value(Inf, 5)) && nzchar(compare_value(NaN, 1)))
inf_a <- write_text("a10.csv", c("plan,cost", "keep,Inf", "shade,NaN"))
inf_b <- write_text("b10.csv", c("plan,cost", "keep,Inf", "shade,NaN"))
inf_c <- write_text("c10.csv", c("plan,cost", "keep,-Inf", "shade,NaN"))
check("CSV Inf against Inf is the same, Inf against -Inf differs at its cell",
      compare_file(inf_a, inf_b)$status == "same" &&
        identical(compare_file(inf_a, inf_c)$where, "row 1, column cost"))
check("a missing folder stops the comparison",
      inherits(try(compare_stored(file.path(tempdir(), "no_such_a"), file.path(tempdir(), "no_such_b")),
                   silent = TRUE), "try-error"))
rscript <- file.path(R.home("bin"), "Rscript")
status_missing <- suppressWarnings(system2(rscript, c("90_support/tools/compare_stored.R", file.path(tempdir(), "no_such_a"),
                                                       file.path(tempdir(), "no_such_b")), stdout = FALSE, stderr = FALSE))
empty_a <- file.path(tempdir(), "compare_empty_a")
empty_b <- file.path(tempdir(), "compare_empty_b")
dir.create(empty_a, showWarnings = FALSE)
dir.create(empty_b, showWarnings = FALSE)
status_empty <- suppressWarnings(system2(rscript, c("90_support/tools/compare_stored.R", empty_a, empty_b), stdout = FALSE, stderr = FALSE))
check("the terminal tool exits 1 for missing folders and for zero files compared",
      status_missing == 1L && status_empty == 1L)

# ---- 5. result ----------------------------------------------------------------------------------
unlink(c(work, dir_a, dir_b, empty_a, empty_b), recursive = TRUE)

if (length(fails) == 0) {
  cat(sprintf("all %d compare tests passed\n", n_checks))
} else {
  cat("FAILED:\n", paste0("  - ", fails, collapse = "\n"), "\n", sep = "")
  quit(status = 1)
}
