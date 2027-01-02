# Portable interactive experience

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** pattern — build it in the target project

**Category:** AI · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · 0/6 invariants verified, 6 partial · **Risk:** low — public, read-only, bundled data; local per-instance limits and an off switch

One interactive experience (a picture, a form, a calculator, a 3D browser) declared once as a contract (state schema, actions with input schemas, snapshot, description, address codec) and offered through several exposures that all run that contract: the website page, WebMCP site tools, an open read-only MCP server with an MCP Apps View, and plain state-JSON and picture links. The state travels as the page's own URL, so a handoff between a person, a browser agent and an AI host is stateless and reproducible.

**When to use:** Use when a person and an AI agent should both be able to open, change and hand over the same interactive state, whether on your site, in a browser agent, or inside an MCP host, without an account or server-side session.

**Capabilities:** experience contract · state in the address · webmcp site tools · declarative webmcp form · open read-only mcp · mcp apps view · standalone picture · experimental rounds · rendering fallback

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/portable-experience)

**Needs:** conditional key-value-store (when more than one instance serves and each cap must hold globally: only the shared store counts a key across instances; the in-process fallback bounds it per instance, so a caller spread over N instances can get up to N × max per window and the audience's MCP hosts render MCP Apps; via rate-limiting)

## Avoid when

- The experience changes stored data or needs the person's identity: that is an authenticated tool behind your own approval flow, not an open read-only surface
- The state cannot be written into a URL of reasonable length (uploads, large documents): hand over a reference instead
- Only one exposure matters (a page for people, or a tool for agents): build that one directly

## Alternatives

- **A plain page with schema.org structured data and nothing else** — prefer when agents only need to read the state, never to change it or show it interactively
- **An authenticated MCP server with per-user state** — prefer when the experience must remember or change something for a known person

## Docs

- `docs/blueprint/experiences/portable-experiences.md` — Architecture, contract, reference experiences E1–E6, rounds, limits, security, compatibility matrix ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/experiences/portable-experiences.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/experiences/portable-experiences.md))

## Code

- `src/lib/experiences//` — Framework-free contracts, addresses, parameter experiences, pictures, rounds, site tools ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/experiences/) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/experiences/))
- `src/lib/server/mcp/experiences//` — The isolated open MCP server's tools ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/mcp/experiences/) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/mcp/experiences/))
- `src/lib/server/mcp/apps/view/experience.ts` — The generic MCP Apps View for E1–E5 ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/mcp/apps/view/experience.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/mcp/apps/view/experience.ts))
- `src/lib/components/experiences//` — The website exposure ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/components/experiences/) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/components/experiences/))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/experiences/experience-address.test.ts` — partially verifies (passed, current) · covers address-is-state (partly), untrusted-input-controlled (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/experiences/experience-address.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/experiences/experience-address.test.ts))
- unit-test `src/lib/experiences/parameter-experience.test.ts` — partially verifies (passed, current) · covers one-contract-validation (partly) · claims: Five parameter experiences derive their state schema, actions, addressing and description from field declarations; a form shows its result only once submitted and an edit reopens it. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/experiences/parameter-experience.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/experiences/parameter-experience.test.ts))
- unit-test `src/lib/server/mcp/experiences/tools.test.ts` — partially verifies (passed, current) · covers untrusted-input-controlled (partly), stateless-exposures (partly) · claims: The experiences MCP shares no tool and no ui:// resource with the Pattern MCP or MCP 3D, and every tool is annotated read-only and closed-world. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/mcp/experiences/tools.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/mcp/experiences/tools.test.ts))
- unit-test `src/routes/api/experiences/experience-reads.test.ts` — supports claims only (passed, current; covers no invariant) · claims: State and picture routes answer an unknown experience, an unknown class and an over-long query with controlled 404/400/414 responses, pictures carry a deny-all CSP, the round switch never redirects off the site, and EXPERIENCES_SURFACE=off withdraws them. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/experiences/experience-reads.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/experiences/experience-reads.test.ts))
- browser-test `tests/browser/reference-experiences.spec.ts` — partially verifies (passed, current) · covers mechanisms-isolated (partly), fallback-same-picture (partly), one-contract-validation (partly) · claims: Chromium's declarative WebMCP derives a tool from the E2 form, the agent fills it, the person submits, and the page answers through respondWith with the contract's snapshot. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/reference-experiences.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/reference-experiences.spec.ts))
- unit-test `src/lib/experiences/experience-site-tools.test.ts` — partially verifies (passed, current) · covers one-contract-validation (partly) · claims: Every contract action plus a handoff is registered with read-only ones marked, all are withdrawn through one signal, a looping agent is stopped by the budget, and a tool the browser refuses is not reported as published. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/experiences/experience-site-tools.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/experiences/experience-site-tools.test.ts))

## Proof

- `/showcases/experiences` (app route, outside the showcase catalog)

## Invariants

- `address-is-state` [partially verified] Every state has a website address that reconstructs exactly that state, and every exposure reads and writes the same address: a handoff needs no token and no server-side session.
- `one-contract-validation` [partially verified] Every exposure changes the state only through the contract's own actions, so a value one exposure refuses is refused by all of them, with the same issues.
- `untrusted-input-controlled` [partially verified] An address, state or argument from outside is read without trust: too long, badly encoded, unknown, ambiguous or conflicting input is refused or falls back with a named issue, never an exception and never a guess between two readings.
- `stateless-exposures` [partially verified] No exposure stores state; whatever a session holds travels in each call, so two sessions cannot see each other.
- `mechanisms-isolated` [partially verified] Which exposures a page offers is decided by one explicit, visible configuration, so testing one mechanism is never silently influenced by another.
- `fallback-same-picture` [partially verified] A rendering path that may be unavailable has a fallback that draws the same computed picture, and the path actually taken is reported, never assumed.

## Emulation notes

- Keep the experience contract framework-free and let every exposure be a thin adapter over it; the contract is what you port, the exposures are what a host happens to support.
- A host compatibility claim needs a recorded run in that host; an SDK test host proves the protocol, not the host.

## Relationships

**Composes (constituents of its solution)**

- [MCP App provider](mcp-app-provider.md) — conditional when the audience's MCP hosts render MCP Apps: The interactive View inside an MCP host is an MCP App: network-less, read-only, with a complete text and structuredContent answer for hosts that render none.

**References (context only, never a step)**

- [WebMCP publication of client actions](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/webmcp.md) — The same browser API, a different publication: these site tools publish an experience contract on a public page (no consent catalogue, no account), where webmcp publishes the app's client-action catalogue.
- [URL state](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/url-search-state.md) — The same idea for one page's view state; here the address is also the handoff format between exposures and hosts.

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/design-philosophy.md) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.
- [Secure by Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/secure-by-design.md) — Records that add a connection, a secret, an endpoint or stored personal data answer its seven questions in order, and write down an answer that does not hold.

**Assumes (platform conventions in scope)**

- [Multi-client core](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/multi-client-core.md) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).
- [Component-first UI system](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/component-system.md) — UI records are built from the layered component system (component-first).

**Referenced by**

- [Adaptive spatial rendering](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/adaptive-spatial-rendering.md)


---

_Machine-readable record: `portable-experience` in `pattern-library/registry.json`._
