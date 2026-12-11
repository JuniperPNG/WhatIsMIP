# =================================================================================================
# 00_machine.R — record which computer and software produced the timings
# =================================================================================================
# ROLE     Sourced by the benchmark scripts. Timings mean nothing without the machine they were
#          measured on, so each script writes 90_support/data/timings/machine.yml beside its CSV.
# PRIVACY  Records the processor model, core count and software versions only. No user name and
#          no computer name are written.
# =================================================================================================

machine_description <- function() {
  cpu <- tryCatch({
    if (.Platform$OS.type == "windows") {
      out <- suppressWarnings(system2("powershell", c("-NoProfile", "-Command", "(Get-CimInstance Win32_Processor).Name"),
                                      stdout = TRUE, stderr = FALSE))
      trimws(out[nzchar(trimws(out))][1])
    } else if (file.exists("/proc/cpuinfo")) {
      sub(".*:\\s*", "", grep("model name", readLines("/proc/cpuinfo"), value = TRUE)[1])
    } else {
      trimws(system2("sysctl", c("-n", "machdep.cpu.brand_string"), stdout = TRUE)[1])
    }
  }, error = function(e) NA_character_)
  if (is.na(cpu) || !nzchar(cpu)) cpu <- Sys.getenv("PROCESSOR_IDENTIFIER", "unknown processor")
  list(
    measured_on    = format(Sys.Date()),
    processor      = cpu,
    cores_physical = parallel::detectCores(logical = FALSE),
    cores_logical  = parallel::detectCores(logical = TRUE),
    operating_system = paste(Sys.info()[["sysname"]], Sys.info()[["release"]]),
    r_version      = paste(R.version$major, R.version$minor, sep = "."),
    highs_package  = as.character(utils::packageVersion("highs")),
    ompr_package   = if (requireNamespace("ompr", quietly = TRUE)) as.character(utils::packageVersion("ompr")) else NA,
    solver_threads = 1L,
    note           = "Timings are from one ordinary computer with other programs running. Read the shapes, not the exact seconds."
  )
}

write_machine_file <- function() {
  dir.create(file.path("90_support", "data", "timings"), recursive = TRUE, showWarnings = FALSE)
  yaml::write_yaml(machine_description(), file.path("90_support", "data", "timings", "machine.yml"))
}
