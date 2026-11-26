# Terrarium — a living little world

**Terrarium Web v1** is a minimalist, self-contained artificial-life simulation, designed to live in a narrow browser window beside your work. It is entirely static: plain JavaScript modules, HTML, CSS and Canvas 2D. **No Rust, Node, npm, Firebase, backend, build step, paid hosting or API key is needed to use the website.**

![Deployment: GitHub Pages](https://img.shields.io/badge/hosting-GitHub%20Pages-8fc6b2?style=flat-square)

> **Scientific qualification:** Terrarium implements real inheritance, developmental mutations, competition, birth and death. This is a genuine *evolution-capable* simulation, but it is not proof that open-ended evolution, complex cooperation or new ecological niches will emerge in a given run. See [DESIGN.md](DESIGN.md) and [VALIDATION.md](VALIDATION.md).

## Deploy to GitHub Pages (no terminal needed)

1. **Download and extract** the Terrarium repository ZIP. The ZIP is a bundle; don't upload the unopened ZIP as your website.
2. On [github.com/new](https://github.com/new), create a repository named `terrarium` (public if using GitHub Free).
3. Add all **contents of the extracted `terrarium-github-pages` folder** to the root of your new repository. You should see `index.html`, `styles.css`, `src/`, `tests/`, `tools/`, `.github/` etc. at the repository root. Use **Add file → Upload files**, or Git, then commit. GitHub's web file uploader might not preserve hidden files or folders in some drag/drop configurations; `.nojekyll` and `.github/workflows/tests.yml` are recommended but not needed to launch the site.
4. In your repository, open **Settings → Pages**. Under **Build and deployment → Source**, choose **Deploy from a branch**. Select branch **main**, folder **/(root)**, then **Save**.
5. Visit `https://YOUR-USERNAME.github.io/terrarium/` after the Pages deployment has completed. Find the exact URL in **Settings → Pages**.

No GitHub Actions deployment configuration is needed. GitHub Pages serves the actual files in the repository directly. The included Actions workflow **only tests** changes; publishing is managed by Pages' branch deployment.

Official instructions: <https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site>

### Alternative: upload with Git

```sh
git init
git add .
git commit -m "Initial Terrarium Web release"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/terrarium.git
git push -u origin main
```

Run this **from the extracted repository folder**. You will need to have created the empty GitHub repository first, and GitHub may ask you to authenticate.

### Preview locally (optional)

Browsers may block local ES-module imports from `file://`, so don't double-click `index.html` if it fails to load. From the repository folder run one of:

```sh
python3 -m http.server 8000
# then open http://localhost:8000/
```

No Python is needed on GitHub Pages. Python here is only for a convenient local static file server.

## Controls

- **UI visibility:** press **U** to reveal or hide the controls and status overlays. The simulation itself always fills the browser window.
- **Pause/play:** stop and resume executed simulation steps without changing organisms.
- **Speed:** ½×, 1×, 4× or 16×. At 1× the target is **8 simulation cycles per elapsed second**, as CPU capacity permits. Rendering is capped to roughly 12 frames/sec.
- **Resize the browser window:** the actual world grid changes width and height to match the habitat aspect. Organisms keep their normalized positions, mineral mass is conservatively remapped, and an environmental-resize event enters the history. The original area target remains approximately 65,536 cells, constrained to 32–512 cells per side. This is **not** just a stretched image.
- **History:** living genotype count, mean generation, body size, lineage count, population sparkline, event log and CSV export.
- **Settings:** toggle genetic mutation, change light and mineral seep (both alter selection pressures), show/hide mineral background, export or import a world, or deliberately start a new world.
- **Extinction:** the screen tells you when all lineages have died. There is no invisible reseeding; only a deliberate new world starts organisms again.

## Automatic saves and optional time-away catch-up

The complete world is checkpointed automatically in the browser's **IndexedDB**, roughly every 30 seconds and when the tab becomes hidden, plus after important controls are used. This includes the mineral field, every organism's genome and energy, population ancestry, RNG state, tick counter, environmental conditions and bounded historical samples. Recomputable spatial scratch buffers are rebuilt on load. Two alternating save slots with validation checksums make it possible to recover a previous checkpoint if the newest is damaged.

**Caveats:** IndexedDB is scoped to the site's origin and browser profile; it may be wiped by private browsing, storage-clearing tools or browser storage policies. A save on tab close cannot always finish, hence periodic checkpoints. The best protection for a world you care about is **Settings → Export world** to save a `.terrarium.json` file and keep an extra copy. Importing one overwrites your current local world after confirmation. Your world is **not** uploaded to GitHub or anyone's servers.

When you return after an absence of at least 30 seconds, Terrarium offers **Option 4 — optional accelerated catch-up**:

1. It uses the elapsed real-world time since the last saved checkpoint and a canonical **8 cycles/second** to calculate missing simulation cycles. For example, 1 hour of absence = 28,800 cycles.
2. You can **run the next 50,000 cycles**, **run the full remaining backlog**, or **skip the missing time** and resume from the last actual cycle.
3. Catch-up runs the *same deterministic world.step()* used in normal play. Actual organisms are born, mutate, compete and die; there is no fake clock jump. Work runs in small cancellable batches, with progress and an intermediate checkpoint every 5,000 executed cycles.
4. If you stop, the unexecuted backlog remains offered. Nothing progresses while the page is closed; catch-up uses your local CPU only **after** reopening.

To bound stored metadata, at most one year of canonical offline cycles is queued. This ceiling is **not** a guarantee that simulating a year is fast or practical: executing millions of genuine steps may take a long time. You can skip the backlog at any time. Tabs hidden while open are paused too. Very short absences (less than 30 seconds) are simply resumed without a prompt.

## Run scientific checks (optional, requires Node.js 20+)

No packages have to be installed. These commands are for testing, **not for running the hosted site**:

```sh
node --test
node tools/headless.mjs --seed 42 --size 128 --steps 10000 --csv history.csv
node tools/headless.mjs --seed 42 --size 128 --steps 10000 --mutation off --csv no-mutation.csv
node tools/experiment.mjs --seeds 10 --steps 100 --size 96
```

`tools/headless.mjs` prints real elapsed time, throughput and final ecological measurements. `tools/experiment.mjs` seeds equal numbers of two *pre-existing* enzyme-allocation genotypes (phototrophy vs mineral feeding), **with mutation disabled**. It compares dim illumination (0.1) and bright illumination (1.6), holding everything else constant, across independent RNG seeds. The purpose is to establish **environment-dependent selection among existing variants**, not to claim the invention of new traits. Overly long runs in darkness can drive both competitors extinct: the experiment reports these cases rather than treating extinction as an evolutionary victory.

The tests cover: genome/body connection and topological change, inheritance and mutation control, the energy budget of reproduction, finite resources, inefficient energy transfer via contact, extinction, mineral conservation during resizing, byte-for-byte checkpoint future continuation, corrupted backup rejection, differential selection, bounded long runs, and deterministic RNG.

## Repository layout

```text
terrarium-github-pages/
├── index.html                  # GitHub Pages entry point
├── styles.css                  # Dark responsive interface
├── favicon.svg
├── .nojekyll                   # Serve files without Jekyll processing
├── src/
│   ├── app.js                  # Controls, clock, optional catch-up, history
│   ├── render.js               # Actual body-part Canvas 2D rendering
│   ├── storage.js              # IndexedDB, two-slot save, backup export
│   └── engine/
│       ├── rng.js              # Saved deterministic pseudorandom generator
│       ├── genome.js           # Developmental grammar and mutations
│       ├── world.js            # Energetics, ecology, reproduction and resize
│       └── codec.js            # Binary field encoding and checksums
├── tests/world.test.js         # Automated simulation tests
├── tools/headless.mjs          # Deterministic experiment runner
├── tools/experiment.mjs        # Selection controls
├── .github/workflows/tests.yml # CI tests; does not deploy
├── DESIGN.md                   # Rules, trade-offs, scientific limitations
├── VALIDATION.md               # Actual tests and headless measurements
├── package.json                # Optional Node commands; no dependencies
└── LICENSE
```

## Practical boundaries

- The simulation runs when the page is open and active, **not** continuously on a GitHub server. GitHub Pages only hosts files.
- Mutation creates both harmful and neutral changes. Branching geometry can actually change, but there is no guarantee of increasing complexity or novelty.
- Cell bodies currently overlap and pass through one another. Shading, crowding and contact extraction have local spatial effects, but there is no rigid cell physics, free multicellularity or abiogenesis.
- The model has explicit energetics but is not a complete thermodynamic or chemical model.
- Individual bodies are limited to 32 parts, the living population to 800 organisms and historical rings are bounded. Hitting the population cap can distort selection; inspect populations in long experiments.
- Reproducible future trajectories are tested in the **same JavaScript runtime**. Cross-browser math implementations can differ slightly, so bit-for-bit identical long runs on every browser are not guaranteed.
- No battery/CPU guarantees are made for every device. Normal mode is intentionally conservative; intensive catch-up and 16× mode use more CPU.

## License

MIT. See [LICENSE](LICENSE).
