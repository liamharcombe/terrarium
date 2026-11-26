# Validation record for Terrarium Web v1

All figures here are from **executed programs**, not predicted performance. Machine and JavaScript runtime differences are expected. This record is not a guarantee of biological novelty or ecological stability.

## Environment

- Authoring environment: containerized Linux, Node.js v22.16.0, no Chromium/Firefox or graphics session available.
- The simulation, deterministic checkpoint codec and a mocked IndexedDB two-slot transaction were executable. The actual browser UI, real IndexedDB transaction scheduling, and GitHub Pages deployment were **not** interactively tested in a browser.

## Test suite

Command: `node --test`

**13 tests passed, 0 failed**. Coverage includes topology-changing mutations, child inheritance with mutation disabled, reproduction accounting, source-free starvation, contact-extraction energy loss, extinction without reseeding, conservative habitat reshaping, deterministic snapshot continuation, rejection of damaged exports, selection under changing light, a 5,000-tick bounded world, RNG repeatability, and two-slot checkpoint fallback using a simulated IndexedDB database.

## Headless run

Command: `node tools/headless.mjs --seed 42 --size 128 --steps 10000`

Observed on the authoring host:

- 10,000 simulated ticks in **4.529 seconds**, around **2,208 ticks/s**.
- Final population **52**; distinct genome hashes **16**; mean generation **35.56**.
- Cumulative births **1,912** and deaths **1,860**.
- This is **not** a measurement of browser FPS, desktop CPU percentage, browser memory use, or month-long stability. The run is deterministic under the same JS runtime.

## Differential-selection control

Command: `node tools/experiment.mjs --seeds 10 --steps 100 --size 96`

Two explicitly seeded genotypes start in equal numbers, with identical body plans, one investing heavily in phototrophy and the other in mineral feeding. Mutation is **disabled**, so this tests selection on existing inherited differences rather than evolution of a new adaptation.

| Environment | Mean photo-specialist share at tick 100 | Extinct replicates |
| --- | ---: | ---: |
| Dim light (0.1×) | **6.5%** | 0/10 |
| Bright light (1.6×) | **83.2%** | 0/10 |

These are selection and survival differences under contrasting environmental pressures. They do **not** show spontaneous predation, cooperation, a newly evolved structure, or open-ended evolution. Fully dark extended runs can drive both variants extinct. Further replicated mutation-on controls and reciprocal transplantation would be required to claim evolved adaptation.

## Outstanding validation

- Open the site in Firefox and Chromium to inspect layout, actual Canvas2D rendering, IndexedDB saving, import/export, window resizing and resuming from the last saved cycle after tab visibility changes.
- Profile CPU and memory in the user's actual Linux browser at the normal target speed and 16× speed.
- Run >100,000-cycle trials at default world size across many seeds and monitor cap hits, extinction, net resource flux and lineage turnover.
- Compare mutation-on/off and evolved-vs-ancestor fitness in matched experimental environments.
