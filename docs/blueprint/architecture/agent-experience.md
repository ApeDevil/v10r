# Agent Experience (AX)

How v10r serves AI agents as first-class consumers: a machine-readable docs layer, an agent-facing URL map, self-correcting MCP errors, and a loopable convention checker.

v10r's consumption model *is* agent-mediated — the PRD's thesis is that an AI agent reads these tested patterns and adapts them to a new project. So agent experience here is not a feature bolted onto a human product; it is the delivery mechanism for the product itself. This document describes the four AX surfaces, the contracts they keep, and the constraints that shaped them.

---

## The four surfaces

| Surface | Consumer | Mechanism |
|---------|----------|-----------|
| `.md` docs layer | any HTTP agent (Claude Code, Cursor, and OpenCode send `Accept: text/markdown` today) | every published `/docs/**` page serves raw markdown at its URL + `.md`; the clean URL honors `Accept: text/markdown` with a redirect |
| `/llms.txt` and `/llms/<area>.txt` | agents navigating the docs (llmstxt.org shape) | one screen: what this is, an in-band "Instructions for LLM agents" block, how to connect, and a link per area; each area file lists its published documents with one sentence each |
| Hosted MCP (`POST /api/mcp/public`) | MCP clients without repo access | nine read-only pattern tools, every error carrying a `## Next actions` recovery block |
| Stdio MCP (`mcp/server.ts`) | coding agents with the repo cloned | the same nine tools in an ephemeral, network-isolated container |

Repo-level agent instructions live in `AGENTS.md` (the cross-tool convention) and `CLAUDE.md` (Claude Code specifically); both point here rather than duplicating this content.

Live proof: [/showcases/ax](/showcases/ax) exercises every surface with real requests from the browser — the negotiation redirect, `/llms.txt`, a `## Next actions` error, the protocol-version 400, and an interactive `validate_snippet` loop.

## Nothing is hand-maintained

Every artifact derives from an existing single source of truth, because a parallel corpus that needs manual sync is the documented failure mode of this whole genre (Astro removed its llms.txt over exactly that):

| Artifact | Derived from |
|----------|--------------|
| `.md` responses | `getManifest()` / `getRawMarkdown()` (`src/lib/server/docs/manifest.ts`) — the raw glob is consulted only after a manifest hit, so a blocked or draft doc is structurally unreachable (`src/lib/server/docs/markdown-urls.ts`) |
| `/llms.txt`, `/llms/<area>.txt` | `buildLlmsTxt(getManifest())` and `llmsAreas(getManifest())`: they cannot drift from the docs, and their test holds the map under 10,000 characters, every document in one area file and every address through the `.md` resolver |
| The sentence of a pattern in those files, the search and the page head | `src/lib/server/patterns/record-sentences.json`: written by hand, one complete sentence of at most 120 characters per record, and a test fails for a record without one |
| `validate_snippet` rules | `mcp/snippet-rules.json` (shared by both MCP runtimes) + the `--color-*` names extracted from `src/app.css` at load time |
| README Pattern Index (the marker-delimited region) | `pattern-library/registry.json` via `scripts/patterns/build-derived.ts` (`patterns:build`; staleness gated by `patterns:check`) |
| `docs/pattern-library/*.md` (one page per pattern in its own docs section, → `/docs/pattern-library/<id>`, RAG, `/llms.txt`) | the same registry + generator — pointer pages only, never copied prose |
| `/docs/pattern-library` (the section's catalog index: every pattern + purpose) | the same registry, projected live by `#lib/server/patterns/catalog.ts` — no build step |

## The negotiation contract

Cache safety decided the shape, not convenience. HTML at the clean URL is `Vary`-free; the `.md` URL serves its cacheable markdown to agents only and varies on `Sec-Fetch-Dest`; every negotiated redirect is uncacheable:

| Request | Response | Cache-Control | Vary |
|---------|----------|---------------|------|
| `GET /docs/x.md` (agent) | 200 markdown | `public, max-age=0, s-maxage=3600` | `Sec-Fetch-Dest` |
| `GET /docs/x.md` with `sec-fetch-dest: document` (human) | 303 → `/docs/x` | `no-store` | `Sec-Fetch-Dest` |
| `GET /docs/x` with `Accept: text/markdown` | 303 → `/docs/x.md` | `no-store` | `Accept` |
| `GET /docs/x` (browser) | 200 HTML + `Link: </docs/x.md>; rel="alternate"` | as before | — |

A 308 keyed off a request header without `Vary` would let a shared cache serve the redirect to browsers — that is why the negotiated response is 303 and `no-store`. Wildcards never negotiate (curl's default `Accept` gets HTML), and `sec-fetch-dest: document` never negotiates regardless of the header — a browser navigating to a `.md` URL gets that 303 from the deployment's routing table (`scripts/build/static-delivery-routes.ts`), no function run; on the dev server, and for a doc without a page, it falls through the hook to the docs layout (`docs/+layout.server.ts`), which 303s the suffix away. SvelteKit data requests (`__data.json`, client-router navigations) fall through the same way: serving markdown to them would crash the router's JSON parser. The hook (`docsMarkdown`, stage 4 in `src/hooks.server.ts`) sits above `loadStyle` and `i18n` so no `Set-Cookie` can void `s-maxage` — pinned by an ordering assertion in `handle-chain.gate.test.ts`.

Discovery is layered so an agent finds the map from any entry point: every `/docs` response carries `Link: </llms.txt>; rel="llms-txt"`, doc HTML heads carry `<link rel="alternate" type="text/markdown">`, robots.txt names `/llms.txt`, and `AGENTS.md` lists all four surfaces.

## Self-correcting MCP errors

Every registry-produced tool error ends with a fixed-heading text block:

```
## Next actions
1. `search_patterns` {"query":"pattern"} — lists every pattern in the library.
```

The convention (each rule is a test assertion in `diag.test.ts` / `next-actions.gate.test.ts`):

- the heading is the exact literal `## Next actions` — one grep-able anchor on both surfaces;
- 1–3 numbered entries: backticked tool name, compact JSON args, one clause of *why*;
- argument values are always literals the registry wrote, never caller text — the block adds no echo surface;
- suggested tools exist on the *same* trust surface (a public error never names an admin tool);
- it is **text**, not a structured field — both surfaces are text-only because `structuredContent` makes Claude Code hide the text body entirely.

The hosted `errorResult(body, diag, next)` requires the actions at compile time, mirroring the reasoning that made `diag` required: a new error branch that strands the caller must be a compile error, not a review miss. The transport's two bare literals (unknown-tool, tool-threw) deliberately carry *neither* `diag` *nor* the block — that absence is the telemetry discriminator, and it now signals in both channels.

## validate_snippet

This pattern tool closes the loop `svelte-autofixer` pioneered: submit a snippet, get deterministic line-numbered findings with fixes and doc links, resubmit until clean. It mechanizes the conventions that were previously enforceable only by review: Svelte 5 runes (no `export let`, no `$:`, no stores), component-first, design tokens (including the opacity-modifier trap), Valibot over Zod.

Contracts worth knowing:

- **Findings are a success, not an error.** An `isError` would make agent loops treat the normal case as failure, and it would pollute the `mcp.call_log` capability-gaps meter. Only malformed arguments are errors.
- **Oversize snippets are refused, never truncated** (20 000 chars) — a partially validated snippet reads as clean.
- **The report never echoes snippet content** — findings are `rule at line:column` only, and the argument is named `snippet` precisely because telemetry's `extractQuery` does not read it. Three independent barriers keep caller code out of the call log, pinned by `observer.snippet.test.ts`.
- **The stdio server is a one-directional superset**: it adds a `Bun.Transpiler` syntax pre-check (`syntax-error`) the hosted surface never emits, and it degrades *visibly* (a report footer) if `src/app.css` is unreadable.

## Links and routing stay resolvable

A context file is only as good as the paths it routes to, and practitioner surveys find stale
references in roughly a quarter of AI config files. Two gates keep v10r's from rotting:

- **Instruction files route to paths that exist.** `src/lib/agent-instructions.gate.test.ts`
  reads `AGENTS.md`, `CLAUDE.md` and `.claude/skills/**`. Every backticked repo path, and
  every bare `name/` in a routing table, must resolve. A path named on purpose as absent ("there is no `src/lib/server/i18n/` yet") is an allowance with a reason, and the
  allowance fails once the sentence or the absence goes away. The same files must carry no
  hidden bidi or zero-width characters, the rule-file backdoor class: instructions an agent
  obeys that a reviewer never sees in the diff.
- **Anchors resolve to headings the page renders.** `patterns:validate` resolves every
  `#fragment` in a registry doc ref through `headingAnchors()`
  (`src/lib/docs/heading-anchors.server.ts`), which runs the docs renderer's own
  `remark → rehype-slug` chain. The README TOC's `anchorFor` goes through the same helper, so one
  slugger serves the gate, the TOC and the rendered page.

Not covered: anchors inside chatbot answers. `catalog-citations.ts` still strips the fragment
before it checks a route. Verifying it at runtime would need a per-page heading index on every
turn, and the cited route already lands on the right page.

## Known limitations and anti-goals

- `Cross-Origin-Resource-Policy: same-site` is stamped on every response, so a *browser-context* cross-origin fetch of `/llms.txt` or a `.md` page is blocked. CLI and server-side fetches — the actual agent path — are unaffected. Deliberate: weakening the header for everyone to serve one edge case is the wrong trade.
- **No `llms-full.txt`.** An agent reads the one area file it needs. The text of every document in one file would cost each reader the whole corpus.
- **No SEO motivation.** Google states Search ignores llms.txt; two 100k+-domain studies found zero citation effect. These surfaces exist for agents already fetching v10r, not for crawlers.
- **English only, locale-invariant.** The docs corpus is English by design; `.md` URLs are unprefixed and locale-prefixed variants 308 to them.
