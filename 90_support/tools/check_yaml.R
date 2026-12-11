# =================================================================================================
# check_yaml.R — a ten-second check of the YAML files before a build of ten minutes or more
# =================================================================================================
# USAGE    Rscript 90_support/tools/check_yaml.R        (from the course folder)
# CHECKS   1. glossary.yml, readings.yml and modules.yml in 90_support/data/ can be read. A value that
#             contains ": " must be in quotes, or the whole file fails to read.
#          2. No word is claimed by two glossary entries: every term, key and alias belongs to
#             one entry only. (The build stops on a clash too, but only after several minutes.)
# EXIT     0 when all is well; 1, with the clashing words listed, when it is not.
# =================================================================================================

g <- yaml::read_yaml(file.path("90_support", "data", "glossary.yml"))
norm <- function(x) tolower(trimws(gsub("\\s+", " ", x)))
words <- do.call(rbind, lapply(g, function(e) data.frame(key = e$key, word = norm(c(e$term, e$key, unlist(e$aliases))))))
words <- unique(words)
dup <- words[duplicated(words$word) | duplicated(words$word, fromLast = TRUE), ]
if (nrow(dup)) {
  print(dup[order(dup$word), ], row.names = FALSE)
  quit(status = 1)
}
cat("glossary words unique:", nrow(words), "\n")
invisible(yaml::read_yaml(file.path("90_support", "data", "readings.yml")))
invisible(yaml::read_yaml(file.path("90_support", "data", "modules.yml")))
cat("yaml ok\n")
