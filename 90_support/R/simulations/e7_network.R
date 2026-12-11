# =================================================================================================
# e7_network.R — module E7: module E4's explanations, rebuilt for a toy heat network
# =================================================================================================
# USAGE    Rscript 90_support/R/simulations/e7_network.R  (from the course folder; about 5 minutes)
# WRITES   90_support/data/sim/e7_network.json
# WHAT     Solves the toy town of 90_support/R/network.R, then, for every building but the plant,
#            override  what the network would lose, in profit a year, if the plan were overruled
#                      for that building (connected if it is left out, left out if it is connected)
#            tipping   the yearly revenue at which the building's place in the plan would change.
#                      Revenue enters the profit linearly, so the tipping point is exact: it is the
#                      revenue at which the best plan with the building and the best plan without it
#                      earn the same.
#            knock     the other buildings whose place changes when this one is overruled
#            flip      the best plan when this one is overruled (its pipes and connected buildings)
#          and, for every pipe in the best plan, what the network loses if that pipe cannot be built.
# WHY      The page shows stored results, because about 60 solves of a few seconds each are too
#          slow to repeat at every build. The page re-solves the best plan and checks one tipping
#          point by solving on either side of it.
# =================================================================================================

source("90_support/R/course_helpers.R"); source("90_support/R/network.R")
town <- make_town(seed = 7, n_side = 6, plant_capacity = 45)
best <- solve_network(town)
stopifnot(best$status == "Optimal")
sc <- network_score(town, best$pipes, best$connected)
stopifnot(abs(sc$profit - best$value) < 1e-6, sc$reachable, sc$within_capacity)

b <- town$buildings
users <- setdiff(b$id, town$plant)
rows <- lapply(users, function(j) {
  f <- list(as.integer(!best$connected[j])); names(f) <- j
  alt <- solve_network(town, force = f)
  stopifnot(alt$status == "Optimal")
  override <- best$value - alt$value
  tip <- if (best$connected[j]) b$revenue[j] - override else b$revenue[j] + override
  knock <- setdiff(which(alt$connected != best$connected), j)
  cat(sprintf("building %2d: %s, override %.3f, tipping %.3f, knock-on %d\n", j,
              if (best$connected[j]) "connected" else "left out", override, tip, length(knock)))
  list(id = j, col = b$col[j], row = b$row[j], demand = b$demand[j], revenue = b$revenue[j],
       connected = best$connected[j], override = override, tipping_revenue = tip,
       knock = as.list(knock), flip_pipes = as.list(which(alt$pipes)), flip_connected = as.list(which(alt$connected)))
})

built <- which(best$pipes)
bans <- lapply(built, function(k) {
  alt <- solve_network(town, ban = k)
  stopifnot(alt$status == "Optimal")
  list(pipe = k, from = town$edges$from[k], to = town$edges$to[k], loss = best$value - alt$value,
       dropped = as.list(which(best$connected & !alt$connected)), added = as.list(which(!best$connected & alt$connected)))
})

# ---- the same town with a plant big enough for every building --------------------------------------
# Overruling a building changes others for two reasons: they share its pipes, or they share the
# plant's heat. With the capacity no longer binding, only the first reason is left.
big <- town; big$capacity <- sum(b$demand)
best_big <- solve_network(big)
stopifnot(best_big$status == "Optimal")
knock_big <- sapply(users, function(j) {
  f <- list(as.integer(!best_big$connected[j])); names(f) <- j
  alt <- solve_network(big, force = f)
  stopifnot(alt$status == "Optimal")
  length(setdiff(which(alt$connected != best_big$connected), j))
})
cat(sprintf("uncapped: best %.2f, %d connected, knock-on mean %.2f\n", best_big$value, sum(best_big$connected), mean(knock_big)))

out <- list(
  made = format(Sys.Date()), seed = 7, n_side = 6, capacity = town$capacity, plant = town$plant,
  best = best$value, heat = sc$heat,
  uncapped = list(capacity = big$capacity, best = best_big$value, connected = sum(best_big$connected),
                  pipes = sum(best_big$pipes), knock = as.list(knock_big)),
  pipes = lapply(seq_len(nrow(town$edges)), function(k) list(k = k, from = town$edges$from[k], to = town$edges$to[k],
                                                           cost = town$edges$cost[k], built = best$pipes[k])),
  plant_building = list(id = town$plant, col = b$col[town$plant], row = b$row[town$plant]),
  buildings = rows, bans = bans)
jsonlite::write_json(out, file.path("90_support", "data", "sim", "e7_network.json"), auto_unbox = TRUE, digits = 8, pretty = FALSE)
cat("written 90_support/data/sim/e7_network.json\n")
