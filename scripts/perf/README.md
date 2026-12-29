# Performance harness

Repeatable probes that answer **"is v10r actually fast?"** with numbers, not vibes.
Pairs with the `perf-*` skills (which say *what* to keep fast) — these measure *whether it is*.

**Golden rule:** measure a **prod build** (`vite build` + `vite preview`) or the live
deployment. The dev server's numbers are meaningless (unminified, HMR overhead).

## Probes

| Script | Measures | Needs | Confirms |
|--------|----------|-------|----------|
| `cold-start.sh` | container vite-ready + first TTFB | podman | SSR module-graph regressions |
| `db-explain.ts` | corpus size, HNSW plan, GUCs, hot-query `EXPLAIN ANALYZE` | DB env | pgvector seqscan, index usage, brand-row gate |
| `ttfb.sh` | first-byte across representative routes | running app | load/render cost per route |
| `bundle.sh` | client JS chunks + prerendered HTML weight | a `vite build` | bundle bloat, inline-asset bloat, ISR coverage |
| `browser-compute.ts` | main-thread self time per page (script, style, layout, paint, parse, GC), CPU raster, long tasks, DOM nodes, JS heap; cold and warm visit, fixed viewport, optional reduced motion and sidebar cookie | a build served by `serve-build-output.ts`; `CHROMIUM_PATH=/opt/pw-browsers/chromium` in the cloud | where a file page's browser work goes, before/after a change (headless SwiftShader: CPU rendering only, no GPU) |
| `spatial-render-probe.ts` | per-second CPU task/script time, animation frames, WebGL draws and uploaded bytes, style recalcs and heap of the 3D showcases (static scene; product browser SVG and WebGL) while idle, interacting, at rest, off screen, hidden and minimized, with and without reduced motion; cold and reload bytes; `--equivalence` hashes the static scene's canvas at rest, orbited, zoomed, resized | a build served by `serve-build-output.ts`; `CHROMIUM_PATH` if not `/opt/pw-browsers/chromium` | whether a 3D experience does work while nothing changes, before/after a change (headless SwiftShader: CPU rendering only, no GPU) |
| `spatial-frame-probe.ts` | per frame of an unfold (SVG and WebGL) and of the scrolled narrative: main-thread time against 16.7 ms, distance between frames, script, style and layout; on simulated desktop, mid-phone, low-phone and small-heap profiles, with and without reduced motion, for one build or two in turn; live heap, nodes, listeners and buffers after thirty cycles and a memory-pressure signal | a build served by `serve-build-output.ts`; `CHROMIUM_PATH` if not `/opt/pw-browsers/chromium` | whether a spatial scene stays responsive on a weak device, before/after a change: [spatial-frame.md](./spatial-frame.md) (simulated profiles and software WebGL, no real phone) |
| [`device-acceptance/`](./device-acceptance/README.md) | the scenes of the spatial frame probe on a phone reached over adb: main-thread time and distance between frames, display rate, battery, renderer, what a lost WebGL context leaves, one trace with its checksum; beside them the facts and accessibility checks a person fills in | a build served by `serve-build-output.ts` and an Android phone with Chrome; `--rehearse low-phone` plays it on this machine | whether a real phone is accepted; a rehearsal never is |
| `energy-protocol-probe.ts` | processor time of all browser processes, wakeups, frames, draws, uploads, styles and layouts in windows of fixed length and input: at rest, while a scene unfolds, under sustained motion; for one build, two in turn, or one with known work added; the processor's energy counter and temperature only where the machine has them | a build served by `serve-build-output.ts`; `CHROMIUM_PATH` if not `/opt/pw-browsers/chromium` | whether a change makes the browser work less, and how to measure energy and heat on hardware: [energy-protocol/README.md](./energy-protocol/README.md) (work is a proxy, never joules) |
| `adaptive-geometry-probe.ts` | the unfold and the narrative of the spatial frame probe with every cylinder drawn in full and drawn with as many sides as its size needs: main-thread time per frame, script allocations, live heap, nodes and changed pixels, SVG and software WebGL, on the same simulated profiles; `adaptive-geometry/picture-report.ts` states outline error, picks, faces and paths exactly | nothing served: it builds its own fixture page; `CHROMIUM_PATH` if not `/opt/pw-browsers/chromium` | what less geometry saves and what it changes in the picture: [adaptive-geometry/README.md](./adaptive-geometry/README.md) |
| `frame-bottleneck-probe.ts` | one frame of the same scenes and profiles split by stage from a Chrome trace: script, style, layout, paint, hand-over, raster, display, GPU process; p50, p95 and missed refreshes in motion, at rest and with reduced motion; the same unfold drawn as SVG, by hand, on a 2D canvas and with WebGL, and whether the pictures match | `--part scenes`: a build served by `serve-build-output.ts`; the other parts build their own page; `CHROMIUM_PATH` if not `/opt/pw-browsers/chromium` | which stage keeps a spatial frame above 16.7 ms: [frame-bottleneck/README.md](./frame-bottleneck/README.md) (simulated profiles, no GPU) |
| `motion-work-probe.ts` | the unfold, the ambient motion and the narrative drawn by this tree's SVG component and by another checkout's from the same moments: main-thread time a picture by stage, script allocations, attributes and elements written, live heap, changed pixels | `--against` a second checkout; it builds its own pages; `CHROMIUM_PATH` if not `/opt/pw-browsers/chromium` | what a change to the glyph drawing saves in motion and whether the picture stays: [motion-work/README.md](./motion-work/README.md) (simulated profiles, no GPU) |
| `activation-probe.ts` | what a read-mostly page switches on after it hydrates and what that costs while a reader scrolls: requests and bytes by kind, inline hydration data, observers and their targets, listeners by type, timers, heap after a collection; over a fixed top-to-bottom scroll, observer callbacks, script/style/layout time, DOM writes to visible and hidden elements and the headings each table of contents marks current; `--poll` counts version checks over ten simulated minutes, visible and hidden | a build served by `serve-build-output.ts`; `CHROMIUM_PATH` if not `/opt/pw-browsers/chromium` | whether a page activates work its reader cannot see, before/after an activation change (headless SwiftShader: ranks work, not a phone's milliseconds) |
| `main-thread-probe.ts` | one busy interaction (the boundary comparison on `/showcases/wasm`) under a fixed CPU throttle while keys keep arriving: tasks above 50 ms, key to handler, key to next frame against 16 ms, completion with matching results, and the main-thread work and workers left after leaving mid-run; an idle page is the control; `--profile` names the top functions | a build served by `serve-build-output.ts`; `CHROMIUM_PATH=/opt/pw-browsers/chromium` in the cloud | whether heavy work keeps input waiting, before/after a change (the throttle slows the page, not its workers) |
| `compute-location-probe.ts` | one picture filtered to the same bytes by JavaScript, WebAssembly and canvas filters, on the page and in a worker: time and main-thread time per size, first use, replacing a running job, memory left behind | nothing served: it builds its own fixture page; `CHROMIUM_PATH` if not `/opt/pw-browsers/chromium` | where a browser workload should run: [compute-location/README.md](./compute-location/README.md) |
| `spatial-placement-probe.ts` | the same unfold with its work on the page, in a worker or in the vertex shader, drawn as SVG, WebGL or 2D canvas: main-thread time and pictures shown, first picture, page time per form of transfer, turning back half way, memory, and whether the pictures match | nothing served: it builds its own fixture page; `CHROMIUM_PATH` if not `/opt/pw-browsers/chromium`; `--gpu` on a machine that has one | where the work of a spatial frame should run: [spatial-placement/README.md](./spatial-placement/README.md) (simulated profiles, software pixels) |
| `glyph-upload-probe.ts` | per picture of the product browser's WebGL stage: buffer upload calls and bytes passed to `bufferData`/`bufferSubData`, pictures whose drawn buffer range differs from the array it is uploaded from, a hash of the drawn vertex data, a canvas hash at rest; ambient motion, a transition, a turn and a resize, motion on and off | a build served by `serve-build-output.ts`; `CHROMIUM_PATH` if not `/opt/pw-browsers/chromium` | whether a change to `GlyphCanvas` uploads less and draws the same (API bytes under SwiftShader, not GPU time) |
| `minimum-page-probe.ts` | bytes and requests by kind of a public page's cold load, its client JavaScript by layer and share executed, the service worker's install, and the same for documents derived from that page without hydration, with only the styles it uses, and (toast page) with a plain-script or island version of its interaction; first paint and first answered press on a slowed phone; fails when a derived page's text, links, pixels or behaviour differ | a build served by `serve-build-output.ts`; `CHROMIUM_PATH` if not `/opt/pw-browsers/chromium`; `openssl` for timed runs | how far a page is from its lower bound: [minimum-page/README.md](./minimum-page/README.md) |
| `first-load-probe.ts` | scripts a public page names at the start and those it asks for afterwards, for two builds side by side; first paint and first answered press over a slow link whose edge honours or ignores request priorities, with the script preloads as built, removed or low | one served build per side (`serve-build-output.ts`); `openssl` for timed runs | what a first visit pays for code nobody asked for: [first-load/README.md](./first-load/README.md) |
| `warm-navigation-probe.ts` | input to first frame of a page opened before, by hover, click, keyboard, tap, Back and Forward, with the time spent waiting for page data and the data requests that reached the network; `--sweep` counts what passing over links costs a slow connection | a build served by `serve-build-output.ts --conditional`; `CHROMIUM_PATH` if not `/opt/pw-browsers/chromium` | whether returning to a page is within 50 ms: [warm-navigation.md](./warm-navigation.md) |
| `list-render-probe.ts` | per scrolled frame, key press and edit of a long list: windows cut, row contents rendered, rows, attributes and texts written, main-thread, script and layout time, late frames; where the active row and a row's own input end up after an insert; the working tree against a git revision, keyed rows, and a list that renders every row | nothing served: it builds its own fixture page; `CHROMIUM_PATH` if not `/opt/pw-browsers/chromium` | whether `VirtualList` renders what did not change: [list-render/README.md](./list-render/README.md) |
| `state-architectures-probe.ts` | time per key press, per finished cell and per foreign change, heap per open sheet, cells read and texts written, draft and save sizes for three ways to hold an edited sheet; `--orders` also plays every short order of saves, crashes and foreign changes | nothing served: it builds its own fixture page; `CHROMIUM_PATH` if not `/opt/pw-browsers/chromium` | which state design a document needs: [state-architectures/README.md](../../pattern-library/bench/state-architectures/README.md) |
| `workspace-indexing-probe.ts` | a project indexed for search on the page and in a worker: time, longest standstill, cancelling halfway; requests and use of a simulated remote version when refused, declined, offline or agreed to | nothing served: it builds its own fixture page; `CHROMIUM_PATH` if not `/opt/pw-browsers/chromium` | where a workspace job runs and what it sends: [workspace-indexing/README.md](./workspace-indexing/README.md) |
| `workspace-storage-probe.ts` | a folder of ordinary files against one SQLite file, written through a real folder handle: open, read, edit, save, search and rebuild time on the page and in a worker, memory, write time by file name and size, a browser killed while saving, a damaged block | nothing served: it builds its own fixture page; Xvfb, openbox and xdotool; the npm registry; `CHROMIUM_PATH` if not `/opt/pw-browsers/chromium` | how a workspace in a person's own folder should be stored: [workspace-storage/README.md](./workspace-storage/README.md) |
| `viewer-memory-probe.ts` | GPU contexts, estimated GPU bytes and decoded images held while the model viewer and customizer are opened, changed and closed again and again (gallery dialog, closed mid-download, viewer ↔ customizer, materials, accessories, animations); heap, listeners, nodes, contexts and images still held after forced collections; pictures on the page whose context the browser took | a build served by `serve-build-output.ts`; `CHROMIUM_PATH` if not `/opt/pw-browsers/chromium` | whether repeated use of a 3D viewer is bounded, before/after a lifecycle change (API sizes under SwiftShader, not driver memory) |
| `dev-loop-probe.ts` | seconds from starting `vite dev` to a working page, from a reload to a working page, and from saving a file to the change on the page, with the requests and modules each takes; two or more checkouts in turn | one checkout per side, each with its own `bun install`; `.env.placeholder` in the environment; `PLAYWRIGHT_CHROMIUM_EXECUTABLE` in the cloud | whether a change to the module graph helps the developer; the one probe that measures the dev server on purpose: [removable layers](../../pattern-library/architecture-engineering/dependency-analysis/README.md) |
| `snapshot.ts` | writes the **committed** lab snapshot: client JS, documents, and the transfer of every served class (data, fonts, icons, images, models, Wasm) | a prod `vite build` | bundle and asset regressions, via the gate test |
| `velo-turn-tap.js` | AI turn milestones for BOTH surfaces — headers, `start`, first text, first paint, `finish`, composer ready, metadata bytes, the server's per-lane pipeline; on `/showcases/desk`, also the approval record: click → server verdict (status, steps run) → the panel's confirmed reload, with the human review gap kept apart | paste into the browser console on `/showcases/ai/chatbot` or `/showcases/desk`; **manual, costs Gemini quota** | where a chatbot turn's seconds go, and how long an approved desk change takes to become visible, before/after a change — see "Paired runs" below |

Budgets live in **`src/lib/server/perf/budgets.json`** — one source of truth, read by
the app (`/admin/perf`), the gate test, and these scripts (via `jq`).

`snapshot.ts` is the one that persists. The others print and the numbers vanish, which
is how a 610 KB route sat unnoticed: nothing compared today's build to last week's.
Its output is asserted by `src/lib/server/perf/snapshot.gate.test.ts` inside
`bun run validate`.

Which measured results a gate holds, and which stay advice: [held-results/README.md](./held-results/README.md).

Which benchmarks exist, and how a revision compares with the recorded counts (`bun run bench:compare`):
[benchmark-index/README.md](./benchmark-index/README.md).

## Run

```bash
# DB plans + corpus (read-only; safe against prod). Highest signal.
podman compose run --rm --entrypoint bun app run scripts/perf/db-explain.ts

# Bundle (after a prod build)
podman compose run --rm --entrypoint bun app run build
bash scripts/perf/bundle.sh

# TTFB against a local prod preview
podman compose run --rm --service-ports --entrypoint sh app \
  -c "bun run build && bun run preview --host --port 4173" &
BASE=http://localhost:4173 bash scripts/perf/ttfb.sh

# Cold start
bash scripts/perf/cold-start.sh

# Lab snapshot — MUST be a production build. compose.yaml sets NODE_ENV=development,
# so without the -e override every number is ~9% inflated and the gate rejects it.
podman exec -e NODE_ENV=production v10r bun run build
podman exec -e NODE_ENV=production -e GIT_SHA="$(git rev-parse --short HEAD)" v10r \
  bun run scripts/perf/snapshot.ts
```

## Against an external library

[`external-comparison/`](external-comparison/README.md) compares the resilience policy with Cockatiel on
shared contracts and cost per call. Its library is installed separately, never with the application.

## Not yet automated

- **Core Web Vitals in the lab** — real-user CWV is collected continuously and shown at
  `/admin/perf` (prod lane only; see `docs/stack/quality/performance.md`). What is missing
  is a *synthetic* run on a prod build — drive via the Chrome extension injecting
  `web-vitals`, or add Lighthouse CI.
- **Embeddings-per-turn** — read the Redis embed counter before/after a chatbot turn; costs
  Gemini free-tier quota (1000/day), so it's manual on purpose. SSE first-token is covered by
  `velo-turn-tap.js` above (also manual, same reason).

## Paired runs (the turn tap)

Chatbot fixtures, one conversation each, in this order on `/showcases/ai/chatbot`: `Thanks` ·
`What is Velociraptor?` · `How does this work?` · `Where is the auth showcase? Give me the link.`
Desk fixtures on `/showcases/desk` with synthetic `QA *` files, never real ones: read ("What is in C3?"),
create ("Create a sheet Budget with A1=100"), gated edit ("Set B2 to 42" → approve), plan
("Rename X to Y and set A1" → approve), conflict (edit the cell between review and approve),
failure (second step targets a deleted file). Discard the first request after a dev-server start
(Vite SSR compile, ~12 s).

Baseline and candidate interleaved (B, C, B, C, …), ≥ 5 runs each per fixture, same model, same
corpus; report medians and ranges, p95 only with n stated. Gemini's free tier allows 20 generation
requests per day and every tool step is one — pace at ≤ 15 requests/min and budget a full
comparison at ~120 requests; a 3-run smoke set is fine for an intermediate check, never for the
acceptance claim. Groq's free tier (8 k TPM) cannot finish a grounded or multi-step turn — record
those runs, do not compare them. Open the I/O Log panel before approving on `/showcases/desk`: the tap reads
`tRefreshed` from its entries.
