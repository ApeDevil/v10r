---
name: v10r-communication
description: "v10r reference patterns for Communication in SvelteKit + TypeScript apps (Crossings; Services; Agents; Devices). Use when designing, building or reviewing: rest endpoints, hosted mcp, mcp protocol versioning, mcp authorization, external service, mcp client, a2a server, webmcp, ag-ui, crossing inventory, key exchange measurement, algorithm inventory, service identity, device pairing, release signing — before writing it from scratch, read the matching pattern's contraindications, invariants and emulation notes. 15 patterns, 11 with full emulation cards."
license: MIT
metadata:
  source: "v10r pattern-library registry"
  registry-digest: "fdb666cf16ea96f3"
  generated: "true"
---

# v10r Communication patterns

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

## When to use

Use this agent skill when a task in a SvelteKit + TypeScript project touches Crossings, Services, Agents, Devices and a reference implementation would beat inventing one. v10r is a pattern library for *emulation*, not cloning: adapt the shape and keep the invariants; do not copy files wholesale.

To choose among patterns across groups, or to order several, use the `v10r-architecture-selection` agent skill first.

## Method

1. Find the candidate in the index below. Bold, linked rows are deep cards; the rest are index rows.
2. Fitness first: read its *Avoid when* and *Alternatives*. If the target matches a contraindication, or a simpler alternative fits, stop here — the smallest thing that works wins.
3. Check *Needs* against the target project's infrastructure, and the reference's *Relationships*: what it *builds on* (build or map first), what it *composes* (required, conditional or optional constituents) and what it *specializes* (inherited invariants, never built twice).
4. Deep card: open `references/<id>.md`. Every *Invariant* MUST still hold after you adapt it; the *Emulation notes* say what to change for a new project. Read the linked docs and code on GitHub when you need the real implementation.
5. Index row (no reference file): its docs page is `https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/<id>.md` — pointers to docs, code and proof, but no recorded invariants, so treat it as orientation, not a contract.
6. When the v10r Pattern MCP is connected (`https://www.v10r.dev/api/mcp/public`, or the local stdio server), `get_pattern {ids, sections}` returns the live card and `get_file_excerpt` the cited code; prefer it over these generated copies.

Maturity is derived from the evidence, never declared: **proven** = every declared invariant is verified by current evidence; **demonstrated** = part of the record is; **implemented** = code exists, nothing current verifies it; **planned** = no code. Check the reference before relying on anything short of proven.

## Pattern index

### Crossings

- **[Crossing contract](references/crossing-contract.md)** (**demonstrated**) — Every point where data passes between two parties that do not automatically trust each other is declared once, as typed data…
  - Use when an application talks to more than a few other parties (databases, providers, webhooks, agents, own services, devices)…
  - Avoid when: One or two connections that everybody on the project knows: a paragraph in the README is enough
- **[Transport proof](references/transport-proof.md)** (**demonstrated**) — A provider's statement that its service uses post-quantum key exchange becomes a dated measurement. A script run by hand offers…
  - Use before you call a connection post-quantum, and again when a provider, a runtime or a region changes.
  - Avoid when: The provider runs both ends of the connection: its statement is all you can get
- **[Replaceable cryptography](references/replaceable-cryptography.md)** (**demonstrated**) — Every algorithm in use stands on one typed list with its purpose, its places in the code, who chose it, its status and the way…
  - Use when a project signs, encrypts or hashes in more than one place, or keeps encrypted values for years.
  - Avoid when: One library does all of it and keeps nothing: its version number already says what is in use

### Services

- REST API conventions (`rest-api-conventions`, **demonstrated**) — Defines the file-based +server.ts convention for REST endpoints: Valibot validation, one returned…
- **[External service runtime](references/external-service-runtime.md)** (**demonstrated** · needs required container-host) — A separately deployed service — reference: the Rust/Axum runtime lab, an order-rules engine, in its own OCI container — is…
  - Use when one responsibility needs its own runtime, release cadence or resource profile — a CPU-heavy engine, a component another…
  - Avoid when: The work fits a #lib/server/[domain]/ module — a second deployable doubles what can be down, drift or leak
- **[Caller identity](references/caller-identity.md)** (**demonstrated** · needs v10r's implementation uses container-host) — A service checks who is calling with a short-lived token that the hosting platform signs for the calling application, instead of…
  - Use when your application calls a service of your own, the platform it runs on can issue identity tokens, and a copied secret…
  - Avoid when: The platform issues no identity tokens: a shared secret that is replaced without a gap is the honest choice

### Agents

- Hosted MCP (`hosted-mcp`, **demonstrated**) — Serves the pattern registry and a separate demo-state service over HTTP through distinct trust…
- **[MCP protocol evolution](references/mcp-protocol-evolution.md)** (**demonstrated**) — One endpoint serves both MCP generations — the 2025 initialize handshake and the stateless 2026-07-28 per-request _meta protocol…
  - Reach for this when an MCP server must move to a new protocol revision without breaking the clients still on the old one, or…
  - Avoid when: Every caller is pinned to one revision you control — serve that revision alone
- **[MCP authorization](references/mcp-authorization.md)** (**demonstrated** · needs required relational-db · v10r's implementation uses email-delivery) — A specialized MCP service that needs a user account becomes an OAuth protected resource with its own audience and scope, and the…
  - Use when an MCP host (Claude, ChatGPT, an IDE agent) should call one of your MCP endpoints on behalf of a signed-in user of your…
  - Avoid when: The surface is read-only and reveals nothing per user — keep it public and rate-limited
- **[MCP client](references/mcp-client.md)** (**demonstrated** · needs required llm-provider, external-api, relational-db) — Consume external MCP servers with the official TypeScript client: an SSRF-guarded fetch with no token passthrough, bounded…
  - Use when an assistant should call tools another party operates and you can name and review that peer.
  - Avoid when: The tools are yours — add them to the catalogue instead
- **[Agent to agent](references/agent-to-agent.md)** (**demonstrated** · needs required relational-db, external-api) — Serve a specialist agent over A2A 1.0 with the official JS SDK behind a SvelteKit route (agent card, JSON-RPC, SSE) and delegate…
  - Use when an evaluation belongs to an independently operated agent (another team, language or framework), or when your own…
  - Avoid when: The specialist lives in your own runtime — use a capability or sub-agent
- WebMCP publication of client actions (`webmcp`, **demonstrated**) — Publishes existing client-action contracts to the browser's own agent through…
- AG-UI endpoint over the turn stream (`ag-ui-endpoint`, **demonstrated**) — Serves an existing AI SDK agent to AG-UI clients without a second runtime: RunAgentInput is…

### Devices

- **[Device link](references/device-link.md)** (**demonstrated** · needs v10r's implementation uses wasm-toolchain) — A remote control and a garage door recognise each other over a radio that anyone can hear, send on and disturb. Each remote has…
  - Use to understand or design how two small devices talk without a server in between: a remote and a door, a sensor and its hub.
  - Avoid when: You are about to build a real lock, gate or alarm: take a reviewed protocol and have the product reviewed
- **[Signed update](references/signed-update.md)** (**implemented**) — A device or a person checks who made a release before running it. The maker signs a list of file checksums with two signatures…
  - Use when you ship firmware or a program that is downloaded through places you do not control, and that must stay updatable for…
  - Avoid when: A store, a package registry or the operating system already signs and checks your releases
