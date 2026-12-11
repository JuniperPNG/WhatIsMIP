<picture>
  <source media="(prefers-color-scheme: dark)" srcset="90_support/assets/img/whatismip-logo-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="90_support/assets/img/whatismip-logo.png"> <img
  src="90_support/assets/img/whatismip-logo.png" width="360" alt="WhatIsMIP logo: a matrix of coloured
  cells, with a tree growing from one dark purple cell">
</picture>

# WhatIsMIP: mixed integer programming for landscapes

A visual course in mixed integer programming for conservation and land-use planning, with worked
examples in R.

**Read it online: <https://juniperpng.github.io/WhatIsMIP/>**

This course was built with [Claude Code](https://claude.com/claude-code) (Claude Fable 5.2 and Claude
Opus 5.5), so it may contain errors: please double-check anything you rely on. It was designed for a
starting PhD student's self-directed training, around that PhD and its training needs, such as learning
how to read mathematical formulas aloud in English. Published and designed by
[Juniper Kiss](https://juniperkiss.com).

The pages use only invented data and published papers. The models are solved with
[HiGHS](https://highs.dev/), which is open source, so anyone can re-run them. Only lab D5 adds
[GLPK](https://www.gnu.org/software/glpk/) and [Gurobi](https://www.gurobi.com/), to compare the three.

## Read it

Use the address above, or download this folder and open `docs/index.html` in a browser. The site makes
no requests to the internet and works straight from the disk.

It is a Quarto website: each page is a `.qmd` file in one of the numbered folders, and the built site
is in `docs/`. "What is where" explains the folders.

## Licence

You may use, share and adapt the course for non-commercial purposes. The text, figures and data are
under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/): give credit, link to the licence,
and say whether you changed anything. The code is under the
[PolyForm Noncommercial License 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0), because
Creative Commons [advises against](https://creativecommons.org/faq/#can-i-apply-a-creative-commons-license-to-software)
using its licences for software. `LICENSE` gives the details and names the parts by others, which keep
their own licences.

## Rebuild it

You need:

- **R** 4.3 or later, with the packages `highs`, `prioritizr`, `ompr`, `Matrix`, `ggplot2`,
  `patchwork`, `ragg`, `systemfonts`, `viridisLite`, `scales`, `yaml`, `jsonlite`, `htmltools`
  and `knitr`. Lab D4 and module E3 also need `terra`, `sf` and `exactextractr`. The other
  packages they use, `mgcv` and `MASS`, come with R
- Some pages run extra code only when a package is installed: `ompr.roi` and `ROI.plugin.highs`
  in labs D1 and D3, `Rglpk` in lab D5, `testthat` in module E2. Without it the page still builds,
  and shows that part of its code without running it. Lab D5's Gurobi results are read from stored
  files, so building the site never needs Gurobi
- **Quarto** 1.5 or later (built with 1.10)
- **Node.js**, only for the tests and the local preview server
- **Python 3**, only for the link tools in `90_support/tools/`. `link_references.py` and
  `check_external_links.py` also need PyYAML

From this folder:

```
Rscript 90_support/tools/render.R            # build the site into docs/
Rscript 90_support/tools/render.R --fresh    # the same, re-running every R chunk (10 to 15 minutes)
```

`90_support/tools/render.R` exists because the course is written in a folder that Dropbox syncs. Quarto
creates and deletes working folders while it builds, the sync program locks them, and a plain
`quarto render` stops with "being used by another process". The script builds a copy in the temporary
folder and brings `docs/` and `_freeze/` back. In a folder that is not synced, plain `quarto render`
builds the same site. The script adds two checks: for boxes that did not open, and for files that should
not be in the site.

Quarto re-runs a page's R code only when that page's own source changes (`freeze: auto`). The
stored results are in `_freeze/`. Keep that folder with the sources. Two things follow from this.

- The four pages built from the YAML files (the dashboard, the glossary, the reading list and the
  roadmap) are set to re-run on every build. A change to a file in `90_support/data/*.yml` shows up
  after a normal build.
- A module page does **not** notice when something it reads has changed: a shared script in
  `90_support/R/`, or a stored result in `sim/`, `timings/` or `logs/` of `90_support/data/`. After
  changing any of those, build with `--fresh`.

To look at the site through a local server (some browsers restrict pages opened from disk):

```
node 90_support/tools/serve.js            # then open http://localhost:4848/docs/
```

### Look at it on a phone

`localhost` means the computer itself, so a phone needs the computer's address on the Wi-Fi.

```
node 90_support/tools/serve.js --phone    # prints the address to open, such as http://192.168.1.20:4850/docs/
```

This shares only the built site (`docs/`), on port 4850. Nothing else in the course folder can be read
from the network, and `90_support/tests/test_serve.js` checks that. Stop it with Ctrl+C when you are
done. The plain `node 90_support/tools/serve.js` shares the whole folder, so it answers this computer
only.

On Windows, `90_support\tools\open-course.cmd` does all of this with a double-click: it runs
`serve.js --phone --open`, the course opens in the browser once the server is ready, and the window
shows the address for the phone. Closing the window stops the server. If the course is already
running, the window says so and opens that one. A desktop shortcut can point to this file.

Windows lets no other device in until that port is allowed through its firewall. Do this once, in a
PowerShell window opened with "Run as administrator":

```
New-NetFirewallRule -DisplayName "MIP course phone preview (TCP 4850)" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 4850 -RemoteAddress LocalSubnet -Profile Private,Public
```

The rule opens that one port, and only to devices on the same local network. `Public` is in the list
because Windows treats many home networks as public; leave it out if yours is marked private. Windows
may also ask, the first time the phone server starts, whether to let "Node.js JavaScript Runtime"
through. Choose **Allow access**, with the box for the kind of network you are on ticked (Windows calls
many home networks public). Do not choose Cancel: Windows then adds rules that block Node, and a
blocking rule wins over the rule above, so the phone cannot connect. Allowing Node lets any Node program
through on that kind of network; the plain `node 90_support/tools/serve.js` is unaffected, because it
answers this computer only. If Cancel was chosen, remove the block in an administrator PowerShell:

```
Get-NetFirewallApplicationFilter | Where-Object Program -like '*\nodejs\node.exe' | Get-NetFirewallRule | Where-Object Action -eq 'Block' | Remove-NetFirewallRule
```

To remove the port rule when it is no longer wanted:

```
Remove-NetFirewallRule -DisplayName "MIP course phone preview (TCP 4850)"
```

If the phone still cannot connect: both must be on the same Wi-Fi, and some networks (guest
networks, many university, hotel and café networks) keep devices from reaching each other. A VPN on
the computer can also block local traffic. The address changes from one network to another, so use
the one the server prints.

## What is where

The folders are numbered in the order of the course, and the name of a page's file starts with its
module's code in two digits: module B1 is `02_theory/b01-anatomy.qmd`. Every list of files therefore
shows the modules in their order. Everything behind the pages is in `90_support/`, whose number leaves
room for more parts. Three names are fixed by the programs that look for them: `docs/` by GitHub Pages,
`_quarto.yml` and `_freeze/` by Quarto.

| Path | What it holds |
|---|---|
| `index.qmd` | The dashboard: course map, progress, the live map |
| `01_orientation/`, `02_theory/`, `03_practice/`, `04_labs/`, `05_pipelines/` | Parts A to E, with one `.qmd` file per module or lab |
| `06_shelf/` | Glossary, reading list and roadmap, all generated from the YAML files |
| `docs/` | The built site, which GitHub Pages serves |
| `_freeze/` | The stored results of the pages' R code |
| `_quarto.yml` | The settings of the site: menus, sidebar, theme and footer |
| `90_support/` | Everything behind the pages: `data/`, `R/`, `assets/` (styles, scripts, font and logo), `tools/` and `tests/` |
| `90_support/data/modules.yml` | The course registry. The dashboard and the "next up" button read it |
| `90_support/data/glossary.yml` | Every jargon term, defined once |
| `90_support/data/readings.yml` | Every recommended reference, with its web address and how it was checked |
| `90_support/data/instances.yml` | The tiny two-variable problems shared by the figures and the R code |
| `90_support/data/pipeline.yml` | Module E1's seven steps of a decision pipeline, each with the modules that teach it and an example from another field |
| `90_support/data/model_record.yml` | The record of lab D3's model that module E6 shows; the page stops building if a section is missing or a file it names is gone |
| `90_support/data/methods.yml` | Module C11's families of method and the rules of its chooser figure; one table builds both the page's summary table and the figure |
| `90_support/data/timings/`, `90_support/data/sim/`, `90_support/data/logs/` | Stored results of the slow scripts (see below) |
| `90_support/R/course_helpers.R` | Plot theme, the solver wrapper, the toy landscape |
| `90_support/R/programme.R` | The six-year restoration programme used by modules C4 and C5 |
| `90_support/R/spatial.R` | Grid neighbours, boundary length, and the three spatial models of module C7 |
| `90_support/R/coffee.R` | Lab D3's toy coffee landscape: the world, the model, its plain scorer and its scenarios. Used from D3 onwards; `90_support/tests/test_coffee.R` guards it |
| `90_support/R/layers.R` | Lab D4's invented raster world and its borer samples |
| `90_support/R/rolling.R` | Lab D8's model over several years, and the true income of a plan |
| `90_support/R/closed_loop.R` | Module C12's programme with misread monitoring and partial follow-through |
| `90_support/R/sensitivity.R` | Lab D6's Sobol design and indices, with the Ishigami test function |
| `90_support/R/scaling.R` | Lab D9's sparse builder of the coffee model, and the coarse landscape |
| `90_support/R/network.R` | Module E7's toy heat network, in its traced form and its textbook form |
| `90_support/R/site.R` | Theory modules B14 to B16: one restoration site (degraded, young planting, canopy) with value and policy iteration, the MDP's two linear programmes and a budget, the hidden site's beliefs and alpha vectors, and the Q-learning and SARSA learners |
| `90_support/R/loops.R` | Lab D10's six-plot farm in transition and its three decision loops: the rolling MIP, the exact solver for a known or believed rate, Q-learning, the baselines and the common futures; since 29 November also the scenario MIP, the solver with the lag unknown too, and the farm with a forest action |
| `90_support/R/build_site_data.R` | Runs before every build: checks the glossary and the C11 rules, writes `90_support/assets/js/course-data.js` |
| `90_support/assets/js/lp2d.js` | The maths behind the two-variable figures, with no page code in it |
| `90_support/assets/js/widgets/` | One file per interactive figure |
| `90_support/assets/scss/course.scss` | All styling. On its own it is the light theme |
| `90_support/assets/scss/course-dark.scss` | The dark theme (the default): only the page colours |
| `90_support/assets/css/fonts.css`, `90_support/assets/fonts/` | Noto Sans Math, the one font the site ships, with its licence |
| `LICENSE` | The two licences, and the parts by others that keep their own |
| `90_support/tools/check_yaml.R` | A ten-second check of the YAML files, to run before a long build |
| `90_support/tools/link_references.py` | Puts a link on every reference and every named piece of software in the pages |
| `90_support/tools/check_contrast.js` | Checks that every text colour is readable on its ground, in both themes |
| `90_support/tools/check_external_links.py` | Checks every outside link on the built site, and that every R package the pages name is still on CRAN |
| `90_support/tools/check_internal_links.py` | Checks that every link between the course's own pages, and every `#section` link, leads somewhere |
| `90_support/tools/chart_to_yaml.py` | Module C15: reads the model-choice chart in `../97_Model_choice_chart/` and writes `90_support/data/model_chart.yml` and the figure's payload `90_support/data/sim/model_chart.json`; the course's own links for each model are in `90_support/data/model_chart_links.yml` |
| `90_support/tools/compare_stored.R` | Compares two folders of stored results (JSON and CSV) number by number, with a tolerance, and says which files differ and where; used to check the course after the move to HiGHS 1.15.1-2. Usage: `Rscript 90_support/tools/compare_stored.R <a_dir> <b_dir> [--files f1,f2] [--tol x]`; exit 0 only when every file is the same |
| `90_support/tools/fix_sums.js` | Gives summation signs their full size inside multi-line formulas (run on a page after writing one) |
| `90_support/tools/make_logo.R` | Draws the WhatIsMIP logo into `90_support/assets/img/`: the mark, and the mark above the name, as SVG and PNG with transparent backgrounds, each in a version for light and one for dark pages; and the browser-tab icon, `favicon.svg`. Needs Montserrat Bold, found in the R package gfonts or named in `WHATISMIP_FONT`. Run `Rscript 90_support/tools/make_logo.R`; with `--check-only` it checks the files without drawing them again |
| `90_support/tools/export_public.R` | Copies the public part of the course into the folder of its public repository, and stops at anything personal. Only the author needs it |
| `90_support/tests/` | Tests of `lp2d.js` against answers computed by HiGHS, of the arithmetic inside the figures, of the shared coffee model, and of what the phone preview shares |
| `90_support/tests/test_compare_stored.R` | 14 tests of `90_support/tools/compare_stored.R` (0 against -0, 3 against 3.0, a different key order, a missing folder, infinite values); the fixtures are made in the temp folder |
| `90_support/tests/test_export_public.R` | 38 checks of `90_support/tools/export_public.R` on a small made-up course: private parts stay out, and an edit in the repository is not lost |
| `.gitattributes` | Makes Git keep every file byte for byte, line ends included |

Comments in the code sometimes name `_design/` or `_archive/`. These hold the records of how the course
was built and older versions of its files, and are not published. Nothing needs them.
`90_support/tools/chart_to_yaml.py` reads a chart that is not published either; what it made of the chart,
`90_support/data/model_chart.yml`, is here, and is enough to build the site.

## Slow scripts

Some results take too long to compute while a page builds. Each has a script that writes a file,
and the page reads the file.

| Script | Writes | Used by | Takes about |
|---|---|---|---|
| `90_support/R/benchmarks/01_model_build.R`, `02_tree_search.R`, `03_sweep.R` | `90_support/data/timings/*.csv`, `machine.yml` | B8 | 10 minutes in all |
| `90_support/R/capture_log.R` | `90_support/data/logs/highs_clumped_cover.log` | B6 | under a minute |
| `90_support/R/simulations/c4_replanning.R` | `90_support/data/sim/c4_replanning.csv` | C4, C5 | 11 minutes |
| `90_support/R/simulations/c4_learning.R` | `90_support/data/sim/c4_learning.csv` | C4 | about a minute |
| `90_support/R/simulations/c5_layer_error.R` | `90_support/data/sim/c5_layer_error.csv` | C5 | 2 minutes |
| `90_support/R/simulations/c7_spatial.R` | `90_support/data/sim/c7_penalties.csv`, `c7_neighbours.csv`, `c7_contiguity.csv` | C7 | 2 to 3 minutes |
| `90_support/R/simulations/d3_coffee.R` | `90_support/data/sim/d3_coffee.json` | D3, and the tests | a few seconds |
| `90_support/R/simulations/c8_spare_share.R` | `90_support/data/sim/c8_spare_share.json` | C8 | a few seconds |
| `90_support/R/simulations/b13_two_stage.R` | `90_support/data/sim/b13_two_stage.json` | B13 | a few seconds |
| `90_support/R/simulations/c12_rules.R`, then `c12_summary.R` | `90_support/data/sim/c12_rules.csv`, `c12_summary.json` | C12 | about half an hour |
| `90_support/R/simulations/c14_incentives.R` | `90_support/data/sim/c14_incentives.json` | C14 | a few seconds |
| `90_support/R/simulations/c9_frontier.R` | `90_support/data/sim/c9_frontier.json` | C9 | under a minute |
| `90_support/R/simulations/c10_alternatives.R` | `90_support/data/sim/c10_alternatives.json` | C10 | about a minute |
| `90_support/R/simulations/d6_sobol.R` | `90_support/data/sim/d6_runs.csv`, `d6_sobol.csv` | D6 | about 5 minutes |
| `90_support/R/simulations/e4_explanations.R` | `90_support/data/sim/e4_explanations.json` | E4, E5 | a few minutes |
| `90_support/R/simulations/e7_network.R` | `90_support/data/sim/e7_network.json` | E7 | about 5 minutes |
| `90_support/R/benchmarks/d5_solvers.R` | `90_support/data/timings/d5_runs.csv`, `90_support/data/logs/d5_*.log` | D5 | about 15 minutes; Gurobi is optional, and its log is cleaned of licence lines and user paths before it is stored |
| `90_support/R/benchmarks/d9_scaling.R` | `90_support/data/timings/d9_scaling.csv`, `d9_aggregate.csv` | D9 | about 10 minutes |
| `90_support/R/benchmarks/e7_forms.R` | `90_support/data/timings/e7_forms.csv` | E7 | about 4 minutes |
| `90_support/R/simulations/d10_rolling.R` | `90_support/data/sim/d10_rolling.json` | D10 | about a minute and a half |
| `90_support/R/simulations/d10_pomdp.R` | `90_support/data/sim/d10_pomdp.json` | D10 | about two and a half minutes |
| `90_support/R/simulations/d10_qlearning.R` | `90_support/data/sim/d10_qlearning.json` | D10 | about nine minutes |
| `90_support/R/simulations/d10_compare.R` (after `d10_qlearning.R`) | `90_support/data/sim/d10_compare.json` | D10 | about eight minutes |
| `90_support/R/simulations/d10_scenario.R` | `90_support/data/sim/d10_scenario.json` | D10 | about 17 minutes, ten of them two time-limited landscape solves |
| `90_support/R/simulations/d10_lag.R` | `90_support/data/sim/d10_lag.json` | D10 | about four minutes |
| `90_support/R/simulations/d10_forest.R` | `90_support/data/sim/d10_forest.json` | D10 | under a minute |
| `90_support/R/simulations/d10_cards.R` (after `d10_qlearning.R`) | `90_support/data/sim/d10_cards.json` | D10's decision card, and the tests | under a minute |
| `90_support/R/simulations/b14_b16_site.R` | `90_support/data/sim/site_reference.json` | The figures of B14 to B16, and the tests | under ten seconds |
| `90_support/tools/chart_to_yaml.py` (Python) | `90_support/data/model_chart.yml`, `90_support/data/sim/model_chart.json` | C15's chart, and the tests | a second or two |

Run them from this folder, for example `Rscript 90_support/R/simulations/c4_replanning.R`. If you
change `90_support/R/programme.R`, run the C4 and C5 scripts again; if you change
`90_support/R/spatial.R`, run the C7 script again; if you change `90_support/R/coffee.R`, run
`Rscript 90_support/tests/test_coffee.R` and the scripts that read it. Benchmarks are timed on a machine
shared with other work, so the pages report patterns, not exact seconds. Then rebuild with `--fresh`.
The pages check the stored results against the statements they make and stop the build if the two
disagree.

## Tests

```
Rscript 90_support/tests/make_expected.R         # solve the small problems with HiGHS, store the answers
node 90_support/tests/test_lp2d.js               # check the browser maths against them
Rscript 90_support/tools/check_yaml.R            # ten seconds: the YAML files read, and no glossary word
                                                 # is claimed twice
node 90_support/tests/test_widgets.js            # check the arithmetic inside every figure against the
                                                 # stored results, and the C11 chooser against A2's table
                                                 # and across all 4,096 answer combinations
Rscript 90_support/tests/test_coffee.R           # check that coffee.R still gives lab D3's stored plans
                                                 # and values
Rscript 90_support/tests/test_site.R             # under a minute: the methods in site.R agree with each
                                                 # other, with Bayes' rule by hand, and with what the
                                                 # theory says (B14 to B16)
node 90_support/tests/test_serve.js              # check that the phone preview shares only the site
Rscript 90_support/tests/test_compare_stored.R   # the tool that compares two folders of stored results
                                                 # (14 tests)
Rscript 90_support/tests/test_export_public.R    # the tool that makes the public copy (38 checks; needs
                                                 # Git)
node 90_support/tools/check_contrast.js          # check the colours of both themes for contrast
python 90_support/tools/link_references.py       # list any source a page names without a link (changes
                                                 # nothing)
python 90_support/tools/check_internal_links.py  # after a build: every link between pages, and to a
                                                 # section, leads somewhere, with the same capital letters
                                                 # as the file it names
python 90_support/tools/check_external_links.py  # after a build: every outside link, and every R package
                                                 # the pages link to or install, is still where the
                                                 # course says
```

An R package archived by CRAN keeps a page that loads normally, so a plain link check misses it.
The last check reads that page for CRAN's removal notice. When a package is archived, say so on the
page that uses it, point to where it can still be installed, and add it to `KNOWN_ARCHIVED` in the
script; the check then warns if the package ever returns to CRAN and the note goes out of date.

## Add to it

**A module**

1. Copy an existing page of the same kind, for example `03_practice/c08-land-use.qmd`, and rename it.
   Start the name with the module's code in two digits. The name is also the end of the page's address
   on the site.
2. In `90_support/data/modules.yml`, set the module's `status` to `ready` and give it an `href` (the built
   path, ending in `.html`) and `minutes`.
3. Add the page to the sidebar in `_quarto.yml`.
4. Follow the pattern described on the roadmap page: one question, one picture, R code with a
   `stopifnot` for every number quoted, "Say it aloud" under each formula, misreadings, a
   self-check, a one-breath summary, and reading.

**A glossary term**

Add an entry to `90_support/data/glossary.yml` (the header of that file explains the fields). In a page,
mark a term by putting it in square brackets followed by `{.g}`, or `{.g k="the-key"}` when the words
shown differ from the term. The build stops if a page uses a term that is not defined, or if two entries
claim the same word.

**A reference**

Add it to `90_support/data/readings.yml` with its web address (`link`) and a `verified` note saying how
you checked it. The reading-list page will not build without both. In a module, name it as
`Author (year), *Title*`, then run `python 90_support/tools/link_references.py --write`: it puts the
link on the title, and on every `Author (year)` citation of it in the text.

**Software or a website**

Give its glossary entry a `link`. The address then shows in the term's pop-up and on the glossary
page, and the same command links the first plain mention of it on each page.

**An interactive figure**

1. Write `90_support/assets/js/widgets/your-name.js`. It registers one function,
   `MIP.widgets['your-name'] = function (el, options) { ... }`. Use the helpers in
   `90_support/assets/js/svgkit.js`, and copy the structure of a small existing figure such as `big-m.js`.
2. In the page, write a block with the classes and attributes
   `.mip-widget data-widget="your-name"`. Whatever text you put inside the block is shown if
   scripts are off, so make it a description of what the figure shows.
3. To pass data from R, call `embed_json(your_list, "an-id")` in a chunk with `results: asis`, and
   add `data-source="an-id"` to the block.
4. Every figure works from the keyboard, fits a phone screen, states its current result in a line
   of text, and never starts moving by itself.

**Colours and type**

Figures use three colours from the viridis palette, each with one meaning on every page: teal for
what is allowed, indigo for the goal, yellow-green (always with a dark outline) for whole-number
plans. Text is sans-serif throughout and corners are square. In R these are `course_cols`,
`course_seq` and `course_theme()`; in the browser they are CSS variables read by `svgkit.js`.

The site opens in a **dark theme**, and the switch in the top bar changes to a light one. Both
come from `course.scss`; `course-dark.scss` only replaces the page colours. Charts and interactive
figures look the same in both themes: a light "plate" set into the page, slightly dimmed on the
dark one. That keeps every colour's meaning, and every caption, true in both. New styling for the
inside of a figure goes in the `plate-rules` block of `course.scss`.

Text is set in **Aptos** where the reader has it, then Segoe UI, then the system sans-serif.
Aptos is Microsoft's font and may not be shipped with the site, so install it on the computer
that builds the site (the charts keep the font they were drawn with) and expect other readers to
see the fallback. Formulas use Noto Sans Math, which is shipped in `90_support/assets/fonts/`.

## What must stay true

- The pages use only invented data and published papers. Real study data and unpublished results stay
  out. No file from a folder whose name starts with `_` may reach `docs/`: `90_support/tools/render.R`
  stops if one does. In `_quarto.yml`, a resource pattern starts with `/`, because without it Quarto
  also copies the same path from deeper down.
- No page loads anything from another website. Text uses the reader's own fonts. The one font the
  site ships is Noto Sans Math, for formulas, under the SIL Open Font License.
- Every source a page names is a link: papers, books, courses, software. The addresses live in
  `90_support/data/readings.yml` and `90_support/data/glossary.yml`, and
  `python 90_support/tools/link_references.py` finds any that are missing.
- Both themes pass `node 90_support/tools/check_contrast.js`.
- HiGHS is the default solver everywhere. A commercial solver may be shown as an option, never as
  a requirement, and its logs must not include licence details.
- A statement about a number is backed by code that computes it and a check that it still holds.

