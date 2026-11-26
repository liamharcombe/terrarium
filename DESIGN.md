# Terrarium Web v1 — simulation design and experimental cautions

## Substrate decision

| Substrate | Pros | Cons | Choice |
|---|---|---|---|
| Full Lenia / Flow-Lenia | Continuous morphologies and motion | Convolution-heavy, slow on CPU-only machines; reliable genetic reproduction unclear | No |
| Independent fixed-trait agents | Very efficient, easy to benchmark | Body evolution often superficial | No |
| **Genome-grown connected bodies on a local resource lattice** | Inherited branching shapes alter light interception, resource location and contact encounters; modest CPU demands | Development bounded and organism-level reproduction assumed | **Yes** |

This is a **port of Terrarium's Rust prototype's biological substrate**, not a decorative JavaScript approximation. It is written directly as browser-native, testable JavaScript ES modules so GitHub Pages can serve it without compiling Rust or requiring a package manager.

## World and life cycle

**Environment:** a periodic (toroidal) rectangular resource grid begins around 256 × 256 cells. Mineral/detritus concentration is floating-point and finite. A fixed geological map adds a small amount of mineral every eighth tick (a seep factor of 0.0168 at 100% multiplier, distributed by geology). A five-point conservative stencil diffuses it every eighth tick. Light follows a static broad horizontal gradient with weak, regular seasonal variation. Observers can set light and seep multipliers to 0–2; both changes are recorded. No algorithm tunes climate in reaction to population survival.

**Genome:** 8 local developmental rules. Every rule encodes four cardinal-direction child-state instructions (0 = no child; 1–8 = child state), a four-way enzyme budget (light capture, detritus feeding, contact extraction, motility), and three signed chemotactic/social responses (light gradient, mineral gradient, neighboring density). The same rule can recurse when growing a body. The body is a breadth-first expansion, deduplicated, connected to its root, limited to radius 8 and 32 parts. Mutations alter growth topology, resource allocations and sensing. Some mutations have no expressed effect, and a mutation can be lethal or harmful. **Nothing is assigned a species or an optimality score.**

**Energy and selection:** parts acquire resources from their *real occupied lattice positions*. Sunlight acquisition must consume minerals (0.26 units of mineral substrate per unit of photochemical energy). Detritus consumption yields 0.75 units of energy per mineral. Contact extractors can steal energy from another body occupying one of five local cells; only 68% reaches the extractor. Upkeep depends on body size, active motors, receptors and age. Motors move whole bodies against drag; sensors can turn them along local gradients, combined with random wandering. Organisms die below zero energy and return 0.5 mineral per body part, subject to the local 5-unit cap. Explicit losses dissipate. There is no artificial species balance or periodic population rescue.

**Reproduction:** if parent energy exceeds child provision + construction + safety reserve, it creates a complete new organism and pays for the offspring energy and assembly losses. Births can mutate the rules with probability 0.24, usually one edit; mutation is disabled in a test/control mode. Child lineage points to its founder's parent lineage. Every changed inherited genome forms a new traced lineage even if the mutation is neutral. Lineage hues change slightly from parents and are rendered literally, not reassigned for variety.

**Spatial limits:** parts can overlap and even pass through other organisms. Overlap reduces photons through a crowding/shading factor and permits energy extraction. Only two distinct occupying owners per cell are indexed for contact, while the density counter tracks every part. At most 800 organisms may exist; this hard safety cap matters if reached. Such a cap does not invent diversity, but may suppress further births in unusually productive climates.

**Responsive resizing:** the body lattice itself changes aspect ratio on window resize, while targeting the same approximate cell count. Mineral concentration is conservatively scattered by bilinear mass weights; organism centres scale in normalized coordinates. Birth, death and energy are unaffected by the resize operation, and a `reshape` event is logged. The geology and light map are recomputed for the new shape, so new landscapes create *real changed selection pressures*. Resizing is **not** an evolutionary improvement by itself.

## Experimental integrity

- Natural selection is the differential survival/reproduction of variants under limited, local resources. The engine assigns no fitness value and does not designate predators, prey, or co-operators.
- A genome mutation is **not** by itself evidence of adaptation. A lineage changing morphology is **not** evidence of increased Darwinian fitness. Species labels are deliberately absent.
- Tests demonstrate deterministic succession of saved worlds, inheritance, topology-changing mutations, energy bookkeeping under controlled conditions, starvation extinction, local extraction and capped histories.
- The selection experiment places **two existing genotypes** with different enzyme allocation into the same field, disables mutation, and varies light. Relative frequencies can reverse as lighting changes. This is a genuine *selection* demonstration, not a demonstration that evolution discovered a new morphological strategy.
- To argue adaptation from new mutations, run replicated experiments with mutation enabled versus disabled, sample at fixed intervals, and transplant evolved descendants into identical ancestral environments. Statistical replication and environmental controls matter; visual impressions alone are not sufficient.

## Measurements and history

Snapshots sample: population, distinct genotype hashes, surviving lineage IDs, mean body part count, mean capture/feeding/contact/motor allocations, mean generation, total active energy, mineral mass, cumulative births and deaths. At most 420 samples are retained; older samples are progressively decimated by doubling the sample interval. The most recent 220 events and 1200 lineages are retained. Older ancestry can fall out of memory, which is documented rather than disguised as complete infinite lineage history.

Events include origin, inherited mutations (old/new part counts and allocations), environment controls, resizing and extinction. This compact design bounds memory for long-term running. A manually exported JSON backup includes the active world, current retained ancestry and samples. CSV export includes retained measurements.

## Computational strategy and limitations

The only grid-wide work during evolution is a mineral field pass every 8 steps. Other computation is per living body part; contact lookup uses occupancy maps rather than O(n²) organism pairs. Rendering is independent of tick execution, capped around 12 FPS, and uses browser Canvas 2D. No WebGL, shaders, server jobs, third-party scripts or background workers are necessary. Resource fields, occupancy buffers, populations, bodies and history buffers all have finite caps.

We do **not** claim an eternally stable ecosystem, abiogenesis, unconstrained multicellularity, guaranteed predation, spontaneous cooperation, automatic speciation or validated open-ended complexity. We also do not claim full preservation of every ancestral branch over months: the ancestry log is bounded. The deterministic stepper uses JS numeric arithmetic and a saved 32-bit RNG, so two snapshots continued within the same JS runtime are reproducible; nonidentical floating-point implementations can eventually diverge.

## Next research milestones

1. Quantify extinction fraction and resource-driven steady-state dynamics across seeds and habitat aspect ratios.
2. Run mutation-enabled and disabled populations for 100k+ ticks across many replicates and compare descendant fitness after reciprocal transplants.
3. Quantify actual CPU and memory on a representative integrated-graphics laptop, for normal 1× and 16× mode.
4. Revisit motor placement and mechanical torque only if ancestry data suggests structural evolution would be better supported by the added complexity.
