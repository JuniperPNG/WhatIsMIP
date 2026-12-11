# =================================================================================================
# c12_summary.R — the summary of c12_rules.csv that module C12's figure shows
# =================================================================================================
# ROLE     For each condition (monitoring that misreads or not, crews that reach every site or 70%)
#          and each rule: the mean gain over planning once, its standard error, the gain in the
#          worst tenth of worlds, and how often the plan was changed.
#          90_support/tests/test_widgets.js checks that the figure's own arithmetic on the raw rows
#          gives these numbers.
# USAGE    Rscript 90_support/R/simulations/c12_summary.R        (from the course folder; a second)
# OUTPUT   90_support/data/sim/c12_summary.json
# =================================================================================================

d <- utils::read.csv(file.path("90_support", "data", "sim", "c12_rules.csv"))
d$rule_id <- ifelse(d$rule == "trigger", paste0("trigger_", d$tolerance), d$rule)
base <- d[d$rule == "fixed", c("world", "misread", "carried_out", "earned")]
names(base)[4] <- "fixed"
m <- merge(d, base)
m$gain <- m$earned - m$fixed
keys <- unique(m[, c("misread", "carried_out", "rule_id")])
rows <- lapply(seq_len(nrow(keys)), function(i) {
  k <- keys[i, ]
  g <- m[m$misread == k$misread & m$carried_out == k$carried_out & m$rule_id == k$rule_id, ]
  g <- g[order(g$gain), ]
  list(misread = k$misread, carried_out = k$carried_out, rule = k$rule_id,
       mean_gain = mean(g$gain), se = stats::sd(g$gain) / sqrt(nrow(g)),
       worst_tenth = mean(g$gain[seq_len(ceiling(0.1 * nrow(g)))]), replans = mean(g$replans), worlds = nrow(g))
})
writeLines(jsonlite::toJSON(rows, auto_unbox = TRUE, digits = NA), file.path("90_support", "data", "sim", "c12_summary.json"), useBytes = TRUE)
cat("[c12] summary of", length(rows), "rule-condition pairs written\n")
