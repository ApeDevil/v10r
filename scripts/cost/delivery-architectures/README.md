# Delivery architectures

What the same crawler walk and the same signed-in journey cost when pages are rendered, looked up
as files, or served by the declared table (issue #441, 2026-12-24, base `5616239`).

**Decision: keep the declared static-first table, and publish fewer addresses.** Neither simpler
table wins: rendering runs a function for almost every request, and a plain file lookup answers
four kinds of request wrongly. Each group of declared rules saves runs. What was left to save was
not in the table: 223 of the 440 runs in the walk were "not found" answers to dead links in our own
documentation. Those links now lead to a page or to GitHub, and the walk runs 202 functions.

## Run

```bash
NODE_ENV=production bun run build
bun run cost:delivery            # about a minute; --json <file> keeps every number
bunx vitest run --project unit scripts/cost/delivery-architectures
```

It fails when the declared table answers a request wrongly, renders a minted address, leaks a
reader's data into a file or a cacheable answer, or publishes a link that nothing answers.

## Architectures

All of them route the same build, so files, functions and pages are identical; only the table differs.

- **rendered**: a function answers every public page. The crawlable-address redirect bounds it.
- **file-lookup**: a file when one exists, else the function. No rule reads the request.
- **declared**: the table the build writes.
- **without-…**: declared with one group of rules left out.

## Crawler walk

Every address reachable from the sitemap and the three home pages, each once, honouring no robots
rule. Final build, 10,304 requests. Three runs gave the same counts; CPU is their range.

| Architecture | Files | Redirects by the table | Function runs | MB of files | KB a run | CPU ms a run |
|---|--:|--:|--:|--:|--:|--:|
| rendered | 11 | 0 | 10,293 | 1.7 | 17 | 11.9–12.6 |
| file-lookup | 9,998 | 56 | 250 | 1,649 | 55 | 16.8–18.4 |
| **declared** | 10,034 | 68 | **202** | 1,732 | 61 | 19.6–21.8 |
| without-state-files | 8,054 | 68 | 2,182 | 835 | 6 | 2.0–2.2 |
| without-form-files | 9,998 | 68 | 238 | 1,731 | 58 | 18.2–20.9 |
| without-sign-in-rule | 10,034 | 56 | 214 | 1,732 | 58 | 19.5–20.2 |

Before the links were repaired, the base build had 11,332 requests: 10,512 runs rendered, 488 by
file lookup, 440 declared.

Links to GitHub are longer than the dead ones, so documentation pages also stopped carrying entry
fields they never show. All page data together went from 12,914 to 12,846 KB (gzip).

The price of files is bytes. A crawler that opens every Atlas perspective downloads each as a file,
where the function answers most of them with a short redirect.

## Signed-in journey

Eight pages with a real session on PGlite: six public pages, a form and the reader's settings.

| Architecture | Requests | Files | Function runs | Statements | MB from functions |
|---|--:|--:|--:|--:|--:|
| rendered, full page loads | 8 | 0 | 8 | 32 | 1.2 |
| declared, full page loads | 14 | 6 | 8 | 32 | 0.1 |
| rendered, client navigations | 8 | 0 | 8 | 32 | 0.3 |
| declared, client navigations | 8 | 5 | 3 | 17 | 0.0 |

Files save a signed-in reader no run on a full page load: the page asks for the account state it
cannot contain. They save five of eight runs, and 15 of 32 statements, on client navigations.

## Bounds

- **Address space:** no architecture rendered any of the minted queries.
- **Privacy:** no file and no cacheable answer in the journey held the reader's e-mail address.
- **Right answers:** `file-lookup` fails Atlas search, Atlas perspectives, the custom palette and
  Markdown on request. `rendered` and `declared` pass all four.

The signed-out pages added since (#532) are measured in [remaining-runs.md](./remaining-runs.md).

## Build work

The tables share one build, so its cost is not compared per architecture. Prerendering took about
54 s of a 228 s Vite build, and the four scripts that write the table 2.5 s (one build). Without
files a build would save roughly that much, and most of the 291 MB of static output.

## Limits

- Counts and bytes are lab results from the local router emulation, not production traffic. Bytes
  are uncompressed and count every request; a CDN compresses and browsers cache.
- Every function run of the declared table is made. Others with more than 600 runs are sampled at 60 evenly spaced addresses, so their KB and
  CPU are estimates; the run counts are complete.
- CPU was measured with three processes at once on a shared machine. Cold starts are left out.
- Fewer runs in the walk say nothing about how often crawlers visit. No production effect is claimed.
- Two addresses that pattern records print with a route parameter still run a function
  (`/pair/[code]`, `/showcases/3d/[model]`). They belong to the registry (#445).

## Sources

- [Build Output API configuration](https://vercel.com/docs/build-output-api/configuration): the
  routing table the six architectures vary.
- [SvelteKit page options](https://svelte.dev/docs/kit/page-options#prerender): prerendered content
  is the same for every reader, search parameters are unreadable while prerendering, and pages with
  actions cannot be prerendered. These are the cases the declared table adds rules for.
