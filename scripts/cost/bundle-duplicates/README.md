# Repeated documentation in the function bundles

How much of the function bundles is a repeat, how much of that is the text of `docs/`, and one other
layout tried on a full build. EX-30 (#534), a follow-up of #402. Local builds of `721d1d1` on
2026-12-25; nothing was deployed and no application code, route or deployment file changed.

**Decision: keep the wired layout.** The other layout answers the same and stores 8 to 9 % less,
but the project's own cost model puts that at about 0.1 cent a day, and the build gets no faster.
In exchange the shared request hook would depend on the host serving every `.md` file before a
function. Reopen it when the bundles near `MAX_FUNCTION_BUNDLE_BYTES`, or when the docs layer
changes anyway: it frees 17.8 MB.

## Run

```bash
NODE_ENV=production bun run build
node --experimental-strip-types scripts/cost/bundle-duplicates/docs-text.ts        # about 5 s
cp -a .vercel/output /tmp/wired

NODE_ENV=production bunx vite build --config scripts/cost/bundle-duplicates/split-layout.config.ts
for step in carry-vercel-json request-state-files form-page-files signed-out-page-files static-delivery-routes; do
  bun run scripts/build/$step.ts
done
node --experimental-strip-types scripts/cost/bundle-duplicates/docs-text.ts
cp -a .vercel/output /tmp/split

node --experimental-strip-types \
  scripts/cost/bundle-duplicates/compare-behavior.ts /tmp/wired /tmp/split         # about 50 s
```

Pin `VERCEL_GIT_COMMIT_SHA` for both builds, otherwise the version stamp differs in every page.
Build again without `--config` afterwards: the trial replaces `.vercel/output`.

## What is repeated

The five bundles hold 224.2 MB, of which 92.5 MB is distinct content: 59 % is a repeat. `docs/` is
6.36 MB of Markdown and reaches the bundles in two chunks.

| Bundle | Total MB | All docs (`manifest.js`) | Docs inside the MCP snapshot | What needs the full text |
|---|--:|--:|--:|---|
| `0` default routes | 83.90 | 6.26 | | docs pages, search |
| `1` AI and streams | 58.26 | 6.26 | | search |
| `2` MCP | 40.59 | 6.26 | about 1.6 | the snapshot only |
| `3` external service | 22.61 | 6.26 | | nothing |
| `catchall` | 18.83 | 6.26 | | nothing |

- `manifest.js` is 31.3 MB over the five bundles, 14 % of everything stored.
- Bundles `2`, `3` and `catchall` get it from the docs Markdown hook, which every function shares.
- The MCP snapshot (`pattern-explorer2.js`, 7.7 MB) is one copy of the files that records cite, some
  of them documents. In bundle `2` those documents are present twice.

Text is matched by whole lines of 40 characters or more, 88 % of the bytes of `docs/`, so the
snapshot figure is a lower bound. The `manifest.js` figures are the size of the chunk.

## The layout tried

`split-docs-layout.ts` rewrites two modules while Vite loads them. The index (frontmatter, title and
first paragraph of each document) stays with the shared hook. The text becomes a chunk of its own,
imported only by docs pages, search and the pages that read a doctrine. During the build the hook
reads a document from the repository to write its `.md` file. In a function it has no text and throws.

| | Wired | Split | Change |
|---|--:|--:|--:|
| All bundles, bytes on disk | 224,190,349 | 206,420,363 | −7.9 % |
| Each file deflated alone | 74,501,036 | 68,204,116 | −8.5 % |
| Each bundle as one `tar` and `gzip -6` | 60,504,748 | 55,018,829 | −9.1 % |
| Bundle `2` | 40.59 MB | 34.56 MB | −6.03 MB |
| Bundle `3` | 22.61 MB | 16.58 MB | −6.03 MB |
| Bundle `catchall` | 18.83 MB | 12.80 MB | −6.03 MB |
| Bundles `0` and `1`, each | | | +0.16 MB |
| Build, three each | 192, 196, 203 s | 197, 211, 211 s | not faster, about 10 s slower on average |
| `cost:daily`, idle day, current releases | 5.31 cents | 5.21 cents | −0.10 cent |
| `cost:daily`, idle day, two releases a week | 1.86 cents | 1.82 cents | −0.04 cent |

Bundles `0` and `1` grow because they hold the index and the text.

**Behavior.** Both builds have the same routing table and the same 6,409 published files, after
removing ids that are drawn at random per render. 4,882 requests went to both: every published page
as browser, crawler and a visitor whose pages are rendered, every document as `Accept: text/markdown`
and as `.md`, unpublished documents, and search. 54 answers change from one request to the next on
the wired build too (live showcases). The other 4,828 were identical, and none reached the hook's error.

## Limits

- One machine with 4 cores and three builds per layout. The build difference is close to the spread
  between runs.
- Cents are the model of `daily-cost.ts`, not a bill. How Vercel compresses a stored function is not
  known here; the two compressed rows bracket it only roughly.
- Outbound calls are answered by a mock, so pages that need a database were compared in their failed
  state (63 answers with status 500).
- The function that runs is loaded in Node, not on Vercel. Start-up was not measured: the docs chunk
  is loaded only for an address under `/docs/`, so no gain is claimed.
- On a host that does not serve files before functions, the split layout fails for `.md` addresses.
  An adoption would need an answer for that.
