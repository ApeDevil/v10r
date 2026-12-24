# Dependency footprint

What each direct runtime dependency costs on the finished build, and one costly use tried against
platform capabilities (issue #404, 2026-12-24, base `650afef`). A measurement and an isolated trial:
no application code, manifest or lockfile changed.

**Decision: keep the AWS SDK.** The native version matches it on the cases tested below, for under
1 % of the traced bytes. The gain is 2.9 % of function storage and about 0.12 s on the first
request that reaches object storage in a new instance, with no browser bytes. That does not
outweigh owning a request signer, given the project's preference for maintained protocol
implementations. Reopen it if function storage nears its ceiling or storage routes become hot.

## Run

```bash
NODE_ENV=production bun run build
node --experimental-strip-types scripts/cost/dependency-footprint/census.ts \
  --together @aws-sdk/client-s3,@aws-sdk/s3-request-presigner
node --experimental-strip-types scripts/cost/dependency-footprint/compare-object-store.ts
bunx vitest run --project unit scripts/cost/dependency-footprint
```

Browser bytes need a recording first. It stops the build early and leaves `.svelte-kit/output`
incomplete, so run it in a second worktree, then pass the file to the census with `--client`:

```bash
NODE_ENV=production node --experimental-strip-types \
  scripts/cost/dependency-footprint/record-client-modules.ts /tmp/client.json
```

## What the columns mean

- **Packages, Installed, Functions, Browser** count only what would leave if that one dependency
  were dropped: packages no other direct dependency (runtime or development) still needs. A zero
  means another dependency brings it back, not that it is free.
- **Functions** sums the traced files over all five functions. **Browser** splits each chunk's gzip
  size by the rendered length of its modules, so it is an estimate.
- **Eager** is how many of the 663 server entries import the package statically. **Startup** marks
  packages `hooks.server` imports, which every new instance loads.
- **Import ms** is the median of five fresh Node processes importing every specifier the server
  uses, shared packages included, so the values do not add up.

Not visible here: server code Vite bundles into the application's own chunks (117 of the 268 MB),
packages reached only as peer dependencies, build time per package, and anything on Vercel itself.

## Census

Totals: 267.9 MB in functions (73.4 MB gzip), 2.84 MB browser JavaScript (gzip). Ranked by
function plus browser gzip; dependencies below 60 KB are left out. Table columns use 1 KB = 1,024 bytes,
totals and the trial 1 MB = 1,000,000.

| Direct dependency | Packages | Installed KB | Functions KB (gzip) | Browser KB gzip (est.) | Eager in entries | Startup | Import ms |
|---|--:|--:|--:|--:|--:|:-:|--:|
| `better-auth` | 17 | 6373.9 | 11353.0 (3100.7) | 11.4 | 0 |  |  |
| `@better-auth/passkey` | 24 | 3114.7 | 6672.2 (1832.4) | 3.9 | 36 |  | 336 |
| `@aws-sdk/client-s3` | 71 | 6299.5 | 4302.3 (1051.0) | 0.0 | 29 |  | 123 |
| `three` | 1 | 35635.8 | 4042.7 (800.3) | 200.1 | 0 |  |  |
| `@modelcontextprotocol/client` | 2 | 7261.1 | 3529.5 (836.9) | 0.0 | 9 |  | 106 |
| `@modelcontextprotocol/server` | 1 | 6858.8 | 3295.5 (769.2) | 0.0 | 8 |  | 101 |
| `drizzle-orm` | 1 | 10176.2 | 3083.9 (742.9) | 0.0 | 214 | yes | 302 |
| `@a2ui/agent` | 2 | 12633.9 | 3002.7 (712.5) | 0.0 | 5 |  | 247 |
| `@better-auth/oauth-provider` | 2 | 879.1 | 2686.0 (705.7) | 0.0 | 25 |  | 257 |
| `culori` | 1 | 1082.3 | 1515.1 (526.6) | 14.3 | 10 | yes | 46 |
| `@neondatabase/serverless` | 10 | 666.6 | 1493.0 (506.8) | 0.0 | 216 | yes | 16 |
| `sveltekit-superforms` | 43 | 52200.9 | 1521.3 (461.0) | 12.6 | 0 |  |  |
| `@ai-sdk/openai` | 1 | 3668.8 | 2057.0 (403.0) | 0.0 | 42 |  | 85 |
| `stripe` | 1 | 18394.9 | 2210.7 (374.4) | 0.0 | 0 |  |  |
| `@ai-sdk/google` | 1 | 2648.4 | 1652.9 (366.1) | 0.0 | 42 |  | 83 |
| `@a2a-js/sdk` | 2 | 4635.7 | 1755.5 (354.8) | 0.0 | 11 |  | 47 |
| `maplibre-gl` | 27 | 54285.3 | 185.3 (78.9) | 252.6 | 0 |  |  |
| `qrcode` | 29 | 1664.3 | 872.5 (307.6) | 0.0 | 12 |  | 20 |
| `manifold-3d` | 27 | 11884.2 | 782.5 (291.5) | 0.0 | 0 |  | 8 |
| `write-excel-file` | 1 | 1769.8 | 774.3 (289.4) | 0.0 | 7 |  | 34 |
| `@threlte/extras` | 16 | 5444.5 | 950.1 (249.8) | 19.1 | 0 |  |  |
| `web-push` | 10 | 300.6 | 1003.1 (267.1) | 0.0 | 6 |  | 26 |
| `remark-gfm` | 18 | 538.0 | 750.5 (230.5) | 0.0 | 67 |  | 52 |
| `bits-ui` | 8 | 3264.8 | 461.2 (126.3) | 99.9 | 0 |  |  |
| `exifreader` | 2 | 1538.6 | 792.2 (220.7) | 0.0 | 6 |  | 26 |
| `@vercel/functions` | 18 | 5151.0 | 310.3 (112.7) | 0.0 | 175 | yes | 15 |
| `valibot` | 1 | 1697.9 | 930.9 (107.3) | 3.3 | 135 |  | 11 |
| `sanitize-html` | 7 | 493.8 | 200.6 (62.3) | 32.5 | 13 |  | 44 |
| `remark-directive` | 10 | 231.8 | 278.4 (85.4) | 0.0 | 52 |  | 30 |
| `chart.js` | 2 | 6111.2 | 34.4 (12.8) | 64.5 | 0 |  |  |
| `@upstash/ratelimit` | 2 | 441.6 | 337.8 (73.3) | 0.0 | 156 | yes | 14 |
| `@better-auth/cimd` | 1 | 65.7 | 256.7 (69.7) | 0.0 | 25 |  | 286 |
| `@internationalized/date` | 2 | 1248.8 | 209.6 (63.5) | 5.6 | 1 |  | 18 |
| `gray-matter` | 9 | 504.0 | 182.3 (64.5) | 0.0 | 1 |  | 27 |

What the ranking says about the largest rows:

| Dependency | Platform alternative | Verdict |
|---|---|---|
| `better-auth` and its plugins | none | keep: authentication is not a place for own code |
| `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner` | `node:crypto` and `fetch` | tried below |
| `three`, `maplibre-gl`, `chart.js`, `bits-ui` | none of equal scope | keep: already loaded on demand or used widely |
| `@modelcontextprotocol/*`, `@a2ui/agent`, `@a2a-js/sdk` | none | keep: official protocol implementations |
| `sveltekit-superforms` | none tried | 43 packages and 53 MB installed for validators v10r does not all use; 1.5 MB in functions |
| `sanitize-html` | `Element.setHTML` | not tried: a security boundary that also runs on the server, where the browser API does not exist |
| `uuid` | none for version 7 | no effect: another package needs it, and only a content script imports it |

## The trial: object storage without the SDK

v10r uses eight S3 operations and two kinds of presigned address.
[`object-store-requests.ts`](./object-store-requests.ts) does them with `node:crypto` and `fetch`.

| | AWS SDK | Native |
|---|--:|--:|
| Packages | 109 | 0 |
| Installed | 9.4 MB | 0 |
| In functions, raw (gzip) | 7.67 MB (1.88 MB) | about 0.05 MB (0.02 MB) |
| Import, median (range) | 138 ms (126–174) | 17 ms (13–22) |
| First signature | 15 ms (14–23) | 1.6 ms (1.5–3.0) |
| Signature once warm | 355 µs (301–598) | 41 µs (36–65) |
| Heap after the first signature | 7.1 MB | 0.7 MB |

SDK 3.995.0, Node 22.24.0, 15 fresh processes each in alternating order, on a shared 4-core cloud
container. The native function bytes are the 9.4 KB module (3.4 KB gzip) times five functions, an
estimate. The laboratory milliseconds rank the two; they are not Vercel's.

### Same cases, same answers

`object-store-requests.test.ts` runs both against one local server, with no storage service:

- Presigned GET and PUT addresses are byte-identical to the SDK's for the same query parameters,
  including keys with spaces, accents, emoji, `%2e` and empty segments, and one address matches
  Amazon's published signature example.
- Put, get with a range, head, bucket head, delete and list send the same method, address, body and
  object headers, and return the same fields. A verifier written apart from both accepts every
  signature from either client.
- Missing objects, missing buckets, denied keys, bad signatures and overload reach the same
  `StoreError` kind through v10r's own `classifyS3Error`, with the same number of attempts.

### Differences

- The SDK as configured waits on a silent store without a limit; the native client stops after 30 s.
- `fetch` decodes a stored `Content-Encoding: gzip`; the SDK returns the stored bytes. v10r stores none.
- The SDK adds the CRC32 of an empty body (`AAAAAA==`) to presigned PUT addresses. Whether R2
  checks that parameter was not tested. The native address leaves it out.
- The native client sends a SHA-256 of the body but no CRC32, and uses `Content-MD5` for the
  multi-key delete.
- It has no multipart or streaming upload, credential provider, clock-skew correction or
  per-key errors from a multi-key delete.
- It refuses keys with a `.` or `..` segment, which `fetch` would resolve out of the prefix.

### Portability

`node:crypto` ties the module to Node, Bun, Deno or a Workers runtime with Node compatibility; a Web
Crypto version would make signing asynchronous. `fetch` and `AbortSignal.timeout` exist in all of
them. Cloudflare states that presigning needs only
["an implementation of the AWS Signature Version 4 signing algorithm"](https://developers.cloudflare.com/r2/api/s3/presigned-urls/)
and no contact with R2.

[`aws4fetch`](https://developers.cloudflare.com/r2/examples/aws/aws4fetch), which Cloudflare
documents for R2, is the middle way: 11 KB, no dependencies, MIT, last published in August 2024. It
would leave the signature to a library and only the XML and error mapping to v10r. It was not run
here, because the manifests were to stay unchanged.

### Before anyone adopts it

Run every operation against a real R2 bucket, decide who owns the signer, and measure the build
again. The local server proves agreement with the SDK, not acceptance by R2.
