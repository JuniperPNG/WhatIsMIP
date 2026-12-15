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

## What it covers

- **A. Orientation:** predicting versus deciding, pros and cons, a maths toolkit, and saying formulas
  aloud.
- **B. Theory:** how a model is built and solved, from linear programming and integers to stochastic
  programming and reinforcement learning.
- **C. Practice:** from spatial layers to model inputs, uncertainty, re-optimising through time,
  trade-offs, which model to build, and how ecological theory enters a model.
- **D. R labs:** ten labs, from a first LP and MIP to a toy coffee landscape and three decision loops.
- **E. Responsible pipelines:** research software others can rerun, AI in the pipeline, and
  accountable models.
- **Shelf:** glossary, further reading and roadmap.

The pages use only invented data and published papers. The models are solved with
[HiGHS](https://highs.dev/), which is open source, so anyone can re-run them. Only lab D5 adds
[GLPK](https://www.gnu.org/software/glpk/) and [Gurobi](https://www.gurobi.com/), to compare the three.

## Who made it

Published and designed by [Juniper Kiss](https://juniperkiss.com). The course was designed for a
starting PhD student's self-directed training, around that PhD and its training needs, such as learning
how to read mathematical formulas aloud in English. It was built with
[Claude Code](https://claude.com/claude-code) (Claude Fable 5.2 and Claude Opus 5.5), so it may contain
errors: please double-check anything you rely on.

The site is built with [Quarto](https://quarto.org/) from the pages and R code in this repository; the
built pages are in `docs/`.

## Licence

You may use, share and adapt the course for non-commercial purposes. The text, figures and data are
under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/): give credit, link to the licence,
and say whether you changed anything. The code is under the
[PolyForm Noncommercial License 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0), because
Creative Commons [advises against](https://creativecommons.org/faq/#can-i-apply-a-creative-commons-license-to-software)
using its licences for software. `LICENSE` gives the details and names the parts by others, which keep
their own licences.
