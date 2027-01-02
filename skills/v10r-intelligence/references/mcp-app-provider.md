# MCP App provider

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** pattern — build it in the target project

**Category:** AI · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 unscoped · 1 unverified-showcase) · 0/4 invariants verified, 3 partial · **Risk:** low — read-only data the public MCP already serves; the host's sandbox is the enforcement point

Serve one read-only MCP tool with a ui:// View through the official ext-apps helpers: a self-contained, network-less HTML View built apart from the app, linked by _meta.ui, with a complete text and structuredContent answer for hosts that render no View. The View reuses the tool's own data and the host's theme; it holds no authority of its own.

**When to use:** Use when a tool's answer is easier to explore than to read, such as a graph or a filterable list, and the hosts in your audience render MCP Apps.

**Capabilities:** mcp apps · ui resource · interactive tool result · host theming · text fallback

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/mcp-app-provider)

**Needs:** conditional key-value-store (when more than one instance serves and each cap must hold globally: only the shared store counts a key across instances; the in-process fallback bounds it per instance, so a caller spread over N instances can get up to N × max per window; via rate-limiting)

## Avoid when

- Your audience is CLI agents only: they get the text, so build the text answer and skip the View
- The View would need network access, credentials or writes: keep those behind your own app's approval flow

## Alternatives

- **A generative surface in your own chat** — prefer when the interaction happens inside your app rather than in third-party MCP hosts

## Docs

- `docs/blueprint/ai/mcp-apps.md` — Decision, implementation, security model, host evidence, deferred host requirements ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/ai/mcp-apps.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/ai/mcp-apps.md))

## Code

- `src/lib/server/mcp/apps//` — The explore_patterns tool and its View on the hosted MCP ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/mcp/apps/) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/mcp/apps/))
- `pattern-library/pattern-explorer.ts` — The pure graph projection the tool and the View share ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/pattern-explorer.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/pattern-explorer.ts))
- `scripts/mcp/build-app-views.ts` — Builds the self-contained View document (mcp:apps:build / mcp:apps:check) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/mcp/build-app-views.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/mcp/build-app-views.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/server/mcp/apps/pattern-explorer.test.ts` (3 selected test groups) — partially verifies (passed, current) · covers view-read-only-networkless (partly), view-only-ui-resource (partly) · claims: The committed View document has exactly one inline script and no external script, link, img, iframe, frame, object, embed, base, form, @import or remote url(). Every URL literal in the View document belongs to a fixed allowlist of inert schema/attribution strings. The View inlines the v10r --color-primary token for both the light root and the dark data-theme root. The View resource declares empty permissions and no domain. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/mcp/apps/pattern-explorer.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/mcp/apps/pattern-explorer.test.ts))
- unit-test `src/lib/server/mcp/apps/pattern-explorer.test.ts` (1 selected test group) — partially verifies (passed, current) · covers text-answer-complete (partly) · claims: The explorer registry exposes the same Pattern tools as the public registry, attaches exactly one View to explore_patterns, and dispatches get_pattern identically. An explore_patterns failure for an unknown id returns isError with diag not_found and no structuredContent. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/mcp/apps/pattern-explorer.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/mcp/apps/pattern-explorer.test.ts))
- unit-test `pattern-library/pattern-explorer.test.ts` — partially verifies (passed, current) · covers text-answer-complete (partly) · claims: The explore_patterns tool definition holds only name, description and inputSchema. A focus lists unconditional prerequisites in adoption order after their own foundations, keeps conditional/optional constituents in open rather than steps, and lists every direct and transitive adopter. A focus names exactly the ids it mentions in patterns, summarises the first three invariants with count and maturity, and links the docs page on the given origin. The overview lists exactly the patterns connected by adoption edges, by category, with the most-adopted record as first hub, and excludes reference-only records. A malformed id (number, empty, 513 chars) is refused with invalid_args and a recovery; an unknown id yields not_found. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/pattern-explorer.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/pattern-explorer.test.ts))
- browser-test `tests/browser/interop-lab.spec.ts` — passed, scope not established (counts for nothing) · scope not established ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/interop-lab.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/interop-lab.spec.ts))

## Proof

- [`/showcases/interop`](https://www.v10r.dev/showcases/interop) — Agentic Interoperability Lab — the MCP Apps row records the host evidence

## Invariants

- `view-read-only-networkless` [partially verified] The View is read-only and network-less: every CSP list in _meta.ui is empty and it calls only its own tool through the host.
- `text-answer-complete` [partially verified] The text answer and structuredContent are complete on their own; a host that renders no View loses nothing but the interaction.
- `view-only-ui-resource` [partially verified] The View never ships with the app's client code; it is served only as a ui:// resource.
- `host-claim-recorded-run` [not verified] A host compatibility claim needs a recorded run in that host.

## Emulation notes

- Claude Code shows the model only structuredContent when both are present, so make structuredContent the full answer.
- Some hosts prepend their own CSP meta, which pushes the View's own meta outside head; the declared _meta.ui CSP is the control that counts.

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Hosted MCP](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/hosted-mcp.md) — The View is a ui:// resource of an MCP server; any MCP server endpoint satisfies it.

**Applies (principles to review the work against)**

- [Secure by Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/secure-by-design.md) — Records that add a connection, a secret, an endpoint or stored personal data answer its seven questions in order, and write down an answer that does not hold.

**Assumes (platform conventions in scope)**

- [Multi-client core](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/multi-client-core.md) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).

**Part of**

- [Agentic architecture](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/agentic-architecture.md) (optional)
- [Agentic parametric modeling](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/agentic-parametric-modeling.md) (optional)
- [Portable interactive experience](portable-experience.md) (conditional)


---

_Machine-readable record: `mcp-app-provider` in `pattern-library/registry.json`._
