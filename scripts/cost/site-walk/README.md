# What a crawler makes the whole site do

A walk of the production build by a client that follows every link, with a small and a large blog, and
a check that fails when the walk grows (issue #533, program #506, 2026-12-25, base `d232099`).

**Decision: gate the whole-site walk in `validate:build`.** Until now the gated crawl (`cost:crawl`) covered
the Atlas and the Explorer, and the 193 function runs of #532 were a number to compute by hand. Both read
links from files only. Reading the pages functions render as well shows more runs than the baseline did.

```bash
NODE_ENV=production bun run build
bun run cost:walk                          # about 30 s; part of validate:build
bun run cost:walk --plant next-round       # a planted regression: must fail
bun run cost:walk --plant sign-in-links    # another one: must fail
bun run cost:walk --explainer-states       # about 6 minutes; see "What is still open"
bunx vitest run scripts/cost/site-walk     # synthetic navigation sets of 200 and 20,000 items
```

The build is routed by its own table and its functions run in this process, against Postgres in this
process with synthetic posts. A run without any network interface gives the same counts.

## Result

| Client | Posts | Requests | File addresses | Function runs | Pages rendered | Depth |
|---|--:|--:|--:|--:|--:|--:|
| Crawler, #532 baseline, links of files only | none | 10,318 | – | 193 | – | – |
| Crawler that says so | 40 | 10,980 | 10,136 | 773 | 458 | 3 |
| Crawler that says so | 400 | 13,140 | 10,136 | 2,933 | 2,618 | 3 |
| Browser-shaped crawler | 40 | 10,923 | 10,136 | 716 | 698 | 3 |

- **Bounded:** every walk ends at depth 3. 360 more posts add 2,160 runs, exactly 6 for each post, and
  no file address.
- **More than the baseline:** 297 runs are links a rendered product page makes into the glyph explainer. A
  client that says it is a crawler is sent to the plain page, which is a short run without a render.
- **Half of a post's runs are sign-in pages:** the comments of each post link to sign-in with the address
  of the post, in three languages.

## What fails the check

| Limit | Value | Catches |
|---|--:|---|
| Runs of a route with a parameter or a query | declared in `plan.ts`, per post where it grows | a new state in an address, or more links into one |
| Runs of any other route | one a language | |
| Function runs in all | 1,000 and 8 for each post | links without an end |
| Addresses for each distinct file | 5 (now 4.2) | a file asked for under many queries |
| Depth | 8 (now 3) | a chain of pages |
| A function answer of 500 or more | none | links that were not read |

A wanted growth changes its ceiling in `plan.ts` in the same commit, with the reason.

Planted in the real build: `next-round` stops at 1,320 runs and `sign-in-links` breaks the ceiling of the
sign-in page (755 runs, 142 allowed). The unit tests plant four more in a synthetic site: an endless list,
combined filters, one more address an item, and a file under many queries.

## What other checks already hold

`cost:crawl` keeps the 243 request cases and the Atlas and Explorer crawl, `cost:access` the service calls of
each public route, `cost:delivery` the comparison of architectures. #444 lists results of earlier goals; this
check adds none of its limits again.

## What is still open

- **The glyph explainer** (`/showcases/3d/product-browser/glyphs`) links every mode and step of every specimen.
  A crawler that hides what it is can have 2,982 of those addresses rendered, about 77 ms of CPU each here,
  four times the rest of its walk. The space ends, but it is multiplied by the order of the parameters: the same
  view has two addresses. The gated run finds the 57 entrances and does not ask for them, because the full
  walk takes minutes; `--explainer-states` asks for all. GET forms or one fixed order would shrink it, as #296
  did for conditions.
- **The sign-in link of the blog comments** costs one run for each post and language. The chatbot page adds the
  return address when the link is pressed (#532); the comments could do the same.

Both are product changes outside this goal, so they are named here and not made.

## Limits

- Each address is asked for once. Real crawlers repeat pages and skip others, so this is no forecast.
- The router is an emulation of the documented Build Output API. Nothing here was measured in production.
- The clock moves two seconds a request, so the render budget (60 a minute for each instance) never
  refuses. In production it is a further bound on what one instance renders.
- Links that only a script adds are not seen, nor what a signed-in reader or a form reaches.
- The blog is the only synthetic content: the other live showcases show seeded or empty tables. The blog's
  page buttons are not links, so the walk finds older posts through the sitemap.
