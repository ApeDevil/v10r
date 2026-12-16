# Performance measurement

Two measurement contexts, deliberately never merged. Surfaced at `/admin/perf`, explained at `/showcases/observability`.

| Context | Source | Answers | Enforced by |
|---------|--------|---------|-------------|
| **Field** | real-user telemetry (`analytics.events`, `event_type = 'timing'`) | how fast is it for real visitors, right now | nothing — reported only |
| **Lab** | a production build, committed as `src/lib/server/perf/snapshot.json` | what did this commit do to the bundle | `snapshot.gate.test.ts` |

Field data cannot catch a bundle regression: weight does not appear in RUM until it has already shipped. Lab data cannot tell you the site is slow for users in Australia. Scoring one against the other's budget is the mistake `budgets.json` splits `kind: "lab"` from `kind: "field"` to prevent — a warm local preview and a real user across the internet are not the same measurement, so `ttfb_ms` (600 ms) and `field_ttfb_ms` (1800 ms) are separate budgets.

## Telemetry lanes

The dev server writes into the production analytics database. This is fixed at the source (`telemetry.ts` and `journey-beacon.ts` are `dev`-gated), but the read side filters anyway, for two reasons: rows already written stay in the retention window, and a filter that **reports what it excluded** is the only thing that notices if the source-side gate regresses.

The skew is not symmetric noise. Dev samples come from localhost — no network, no TLS, no cold start — so they pull every latency percentile **down**. Measured over 30 days: 72% of samples were dev rows, and TTFB p75 read 1051 ms against an honest 1431 ms. Contamination made the site look *faster*, so nothing about the number invited suspicion.

**The discriminator** (`db/analytics/lanes.ts`): `web-vitals/attribution` records the CSS selector it blamed, and Svelte's scope-class format differs between builds.

```
dev   nav.flex-1.overflow-y-auto.p-2.s-Xv7_7mcdkQaC.scrollbar-nav
prod  nav.flex-1.overflow-y-auto.p-2.scrollbar-nav.svelte-1e55qdy
```

No extra column, no backfill. `DEV_SCOPE_PATTERN` is written to be valid in **both** POSIX (Postgres `~`) and JavaScript regex, because the SQL filter and the TS classifier must not diverge. It is anchored so it cannot match `svelte-`: the character after `s` must be `-`, and in `svelte-` it is `v`. A pattern matching both would filter out every real sample and show an empty production lane on a healthy deployment.

Targets carrying no scope class at all are `unknown` — excluded, never assumed prod. Within a session, dev wins over prod: one dev marker proves a developer's browser was involved, while a prod marker only proves one component came from a prod build.

## Targets vs ratchets

`budgets.json` holds both, and they do different jobs.

- **Targets** (`budgets`) — where we want to be. Scored on `/admin/perf`, never build-failing. Several are red today; saying so is the point.
- **Ratchets** (`ceilings`) — the measured value at the moment it was accepted. Asserted by the gate. Moved **down** to bank an improvement; **up** only as an explicit, reviewed decision once feature work has used the ~3% headroom — never to absorb a dependency.

The heaviest route (`/showcases/desk`, counted as a visitor receives it: baseline, every layout and the page) is ~511 KB gzipped against a 250 KB target. A gate wired to the target would fail on the commit that introduced it and be muted the same afternoon; ratchets stop the number growing while the target stays visible as the thing still to fix. Lowering a ceiling is how an improvement gets banked.

Ceilings hold every class of bytes the site serves, not only scripts. `scripts/perf/snapshot.ts` classifies each file of `.vercel/output/static` by `src/lib/server/perf/served-file-class.ts` (a kind no class declares fails the snapshot), and `CEILING_CLASSES` in `src/lib/ced/movement-census.ts` names the classes each ceiling holds. The transfer ceilings come in three scopes: whole inventories (`*_total_kb`, a corpus trend, not what a visitor downloads), single assets (`*_largest_kb`), and operations (`page_data_kb` for one client navigation, `search_shard_kb` for opening the palette, `font_view_kb` and `icon_view_kb` for one view). A transfer is the gzip estimate for text, the file itself for already-compressed formats, and the decoded size where the edge encoding was never observed (GLB, Wasm), which bounds the wire from above; the snapshot's `transfer` section keeps decoded, encoded, immutable and revalidated bytes apart per class. What the build cannot see stays outside them: HTTP headers, TLS, redirects, cache revalidation round trips, the edge's actual encoding, and bytes that come from a server function at run time.

Bundle weight suits a gate unusually well: invisible in review (a one-line import can add 100 KB), deterministic (same source, same number), and only catchable before shipping.

## Request topology

A cold view fetches its scripts and stylesheets as separate files: SvelteKit makes every route node (layout, page, error page) a client entry, and Rolldown places each module in a chunk with the modules reached by the same set of entries. Measured on main 1f5b78d in a local production build with Chromium: a cold view of `/`, `/ced`, `/ontology`, a docs page or `/scalability` makes 125–130 requests (about 106 scripts and 14–17 stylesheets), the 3D product browser 150; a repeat view makes 2 network requests and serves the rest from cache; a client navigation 8–11; opening the search palette 2. Two thirds of the scripts are under 1 KB gzipped. Two consecutive builds of the same commit emit byte-identical `_app/immutable` files.

The snapshot holds the deterministic reading: `median_route_files` and `max_route_files` count the script and stylesheet files a route's nodes and the shared baseline name in the client manifest, the files its cold view requests before it runs (109 and 135 on 1f5b78d). They carry no ceiling: the count follows chunking, which features legitimately change, and no grouping has yet shown a safe lower bound.

What was tried, each measured per route against the default on the same commit:

| Grouping | Files per route (median) | Script per route (median gzip) | Why not |
|---|---|---|---|
| `bundleStrategy: 'single'` or `'inline'` | 1–3 | the whole client | loads every route's code, the 3D, speech and model code included |
| Rolldown `entriesAware` groups, merge threshold 4 KB | 109 → 66 | 208.7 → 239.9 KB | moves code onto routes that never ran it (+403 KB on the worst), 19 lazy features grow |
| Groups by layout set, static import closure | 109 → 52 | +300 KB | re-exporting barrels make the static closure far larger than what tree-shaking keeps |
| Groups by exact route set, `includeDependenciesRecursively: false` | 109 → 89 (cold `/` 126 → 88 requests) | 208.7 → 208.2 KB | crashes on hydration: with `preserveEntrySignatures: 'allow-extension'` Rolldown merges modules into route-node chunks and group chunks import each other, so a chunk runs before the Svelte runtime it imports is initialised |
| The same, restricted until no chunk import cycle is possible | 109 → 106 | +1.7 KB | the gain is gone |
| The same, with Rolldown including dependencies (strict entry signatures) | 109 → 33 | 208.7 → 506.5 KB | every module a group reaches joins it, so lazy features grow by up to 760 KB |

The default stays. Any future grouping has to keep the client chunk graph free of static import cycles (the default emits none; check the `imports` of every chunk in `generateBundle`) and keep each route's and each lazy feature's module set unchanged, which `scripts/perf/snapshot.ts` and a per-route module comparison show.

## Regenerating the lab snapshot

**Must** be a production build. A dev-mode build compiles both halves differently and inflates client JS ~9%; the snapshot records its `NODE_ENV` and the gate refuses to score anything that does not say `production`.

```bash
podman exec -e NODE_ENV=production -e GIT_SHA=$(git rev-parse --short HEAD) v10r bun run perf:snapshot
```

Note `compose.yaml` sets `NODE_ENV=development`, so the `-e` override is required — without it every local build number is inflated. Vercel sets production itself, so deploys are unaffected.

**Must** name its source. The container has no git binary, so the host passes `GIT_SHA`; the script refuses to write without it rather than record `null` (the committed snapshot carried `null` for two weeks — a number nobody could reproduce or bisect). `vr` sets it on every container run, suffixed `-dirty` when the tree differs from HEAD, and `snapshot.gate.test.ts` rejects a committed snapshot without one.

## Reading the idle-gap panel

TTFB grouped by how long the platform sat idle before a visit, counting crawler hits (~50× human traffic here — they are what actually keeps a container warm).

It is a **proxy, not an instrument**. It cannot see which container served a request, so a short gap does not prove a warm start: under a crawler burst, requests fan out across many fresh containers, producing short gaps and slow responses together. Two ways to get this wrong, both of which produced a confidently wrong answer before the panel existed:

- Anchoring on the timing event and using `lag()` over all events measures the gap to the **sibling** event of the same page load, milliseconds earlier — every sample lands in `<1m` and the chart shows one bar.
- Excluding crawler hits from the stream massively overstates idle time, because crawlers are what fill the gaps.

The panel refuses to be read as a trend below `MIN_SAMPLES_FOR_P75` per bucket. A curve drawn from n=2 is how an audit reaches a conclusion it has to retract.

## Manual probes

`scripts/perf/` — measure a **prod build** or the live deployment; dev-server numbers are meaningless.

| Script | Measures |
|--------|----------|
| `snapshot.ts` | writes the committed lab snapshot (bundle, prerendered HTML, and the transfer of every served class) |
| `db-explain.ts` | corpus size, HNSW plan, GUCs, hot-query `EXPLAIN ANALYZE` |
| `ttfb.sh` | first-byte across representative routes |
| `bundle.sh` | client JS chunks + prerendered HTML weight |
| `cold-start.sh` | container vite-ready + first TTFB |
| `activation-probe.ts` | what a read-mostly page switches on after it hydrates, and its cost while scrolling |
| `update-detection-probe.ts` | version checks an open tab makes, and when it learns of a deploy (visible, hidden, focus, navigation, reconnect) |

## Related

- [../ops/caching.md](../ops/caching.md) - Edge and Redis caching
- [../../blueprint/analytics/two-lane-model.md](../../blueprint/analytics/two-lane-model.md) - Anonymous vs authenticated analytics lanes
- [./biome.md](./biome.md) - The other gate in `bun run validate`
