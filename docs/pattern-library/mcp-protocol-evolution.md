---
title: "MCP protocol evolution"
description: "One endpoint serves both MCP generations — the 2025 initialize handshake and the stateless 2026-07-28 per-request _meta protocol — through the official…"
category: "Architecture & Request Pipeline"
---

# MCP protocol evolution

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Architecture & Request Pipeline · **Tier:** deep · **Maturity (derived):** demonstrated · 0/7 invariants verified, 6 partial · **Risk:** low — protocol layer owned by the official SDK, pinned exactly; both eras pinned by the SDK clients and the conformance suite

One endpoint serves both MCP generations — the 2025 initialize handshake and the stateless 2026-07-28 per-request _meta protocol — through the official TypeScript SDK v2, composed over the existing tool registries by one bridge module, with the official conformance suite and SDK clients as the regression authority and a benchmark that prices alternatives before anything is adopted.

**When to use:** Reach for this when an MCP server must move to a new protocol revision without breaking the clients still on the old one, or when deciding whether a new MCP capability (Code Mode, tool discovery, an extension) is worth adopting.

**Capabilities:** mcp protocol versioning · dual-era mcp · official mcp sdk · mcp conformance testing · protocol migration · mcp benchmark · server discover

[Explore its composition, dependencies, evidence and adoption plan](/ontology/mcp-protocol-evolution)

**Needs:** conditional key-value-store (when more than one instance serves and each cap must hold globally: only the shared store counts a key across instances; the in-process fallback bounds it per instance, so a caller spread over N instances can get up to N × max per window; via rate-limiting)

## Avoid when

- Every caller is pinned to one revision you control — serve that revision alone
- Your runtime cannot take a dependency at all and cannot run a bundle — then a hand-written layer proven by the conformance suite is the fallback
- Adopting a capability because a vendor ships it — the benchmark and the conformance lane decide

## Alternatives

- **Hand-write the protocol layer (framing, both eras, header checks) and prove it with the conformance suite** — prefer when a measured constraint rules the SDK out — cold start, artifact size or a runtime it does not support
- **Serve only the newest revision behind a separate endpoint** — prefer when the old clients can be pointed at a different URL and the two eras never need one registration

## Docs

- `docs/blueprint/architecture/mcp-evolution/README.md` — Hub: the answers, the decisions and where each file fits ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/architecture/mcp-evolution/README.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/architecture/mcp-evolution/README.md))
- [docs/blueprint/architecture/mcp-evolution/decision-record.md](/docs/blueprint/architecture/mcp-evolution/decision-record) — D1–D10: dual-era, the official SDK on every endpoint (D10), Code Mode and server-side discovery rejected with revisit triggers ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/architecture/mcp-evolution/decision-record.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/architecture/mcp-evolution/decision-record.md))
- [docs/blueprint/architecture/mcp-evolution/matrix.md](/docs/blueprint/architecture/mcp-evolution/matrix) — The living compatibility record the monthly review updates ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/architecture/mcp-evolution/matrix.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/architecture/mcp-evolution/matrix.md))
- [docs/blueprint/architecture/mcp-evolution/process.md](/docs/blueprint/architecture/mcp-evolution/process) — Sources, the monthly review with its SDK bump check, event-driven reviews, the conformance lane, what counts as worth adopting ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/architecture/mcp-evolution/process.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/architecture/mcp-evolution/process.md))
- [docs/blueprint/architecture/hosted-mcp.md](/docs/blueprint/architecture/hosted-mcp) — How the hosted adapter composes the SDK for both eras ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/architecture/hosted-mcp.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/architecture/hosted-mcp.md))

## Code

- `mcp/tool-server.ts` — createToolServer: one tool registry → one SDK McpServer, shared by both transports; registry-owned validation, generic error on a throw ([GitHub](https://github.com/ApeDevil/v10r/blob/main/mcp/tool-server.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/mcp/tool-server.ts))
- `src/lib/server/mcp/http.adapter.ts` — respondToMcpPost: isLegacyRequest → stateless JSON transport or createMcpHandler, one telemetry observation per POST ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/mcp/http.adapter.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/mcp/http.adapter.ts))
- `mcp/stdio-server.ts` — The stdio server: serveStdio over the same bridge, shipped as a bundle the dependency-free entry mcp/server.ts starts ([GitHub](https://github.com/ApeDevil/v10r/blob/main/mcp/stdio-server.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/mcp/stdio-server.ts))
- `scripts/mcp/build-stdio-bundle.ts` — Bundles the SDK into the zero-install stdio container's server; digest-checked staleness gate ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/mcp/build-stdio-bundle.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/mcp/build-stdio-bundle.ts))
- `scripts/mcp/conformance.ts` — The pinned official conformance runner per revision, with per-check baselines ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/mcp/conformance.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/mcp/conformance.ts))
- `scripts/mcp/interface-strategies.ts` — Offline cost model of direct calls, Code Mode, discovery and a hybrid, with the catalogue-size crossover ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/mcp/interface-strategies.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/mcp/interface-strategies.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/mcp/sdk-interop.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers throw-generic-error (partly), one-factory-both-eras (partly) · claims: A real v1 MCP SDK client initializes over HTTP against respondToMcpPost, negotiates a 2025 revision, lists exactly nine read-only pattern tools and gets text content from five real tool calls without isError. An admin mutation tool submitted to the public endpoint is the protocol error -32602, and the internal diag field never reaches the client. Unknown record, missing or wrongly typed argument and a path outside the allowlist answer in-band isError with a message. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/mcp/sdk-interop.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/mcp/sdk-interop.test.ts))
- unit-test `src/lib/server/mcp/sdk-interop.test.ts` (1 selected test group) — partially verifies (passed, current) · covers one-factory-both-eras (partly) · claims: The v2 client's auto mode succeeds on server/discover without initialize or fallback, pin mode connects at exactly 2026-07-28 and reads the server's instructions, and pinning an unoffered revision fails. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/mcp/sdk-interop.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/mcp/sdk-interop.test.ts))
- unit-test `src/lib/server/mcp/sdk-interop.test.ts` (1 selected test group) — partially verifies (passed, current) · covers one-factory-both-eras (partly) · claims: The committed mcp/server.bundle.js, run with bun over stdio, connects in both eras, lists nine tools and answers get_pattern. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/mcp/sdk-interop.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/mcp/sdk-interop.test.ts))
- unit-test `src/lib/server/mcp/http.test.ts` (3 selected test groups) — partially verifies (passed, current) · covers throw-generic-error (partly), registry-sole-validator (partly) · claims: isAllowedOrigin accepts no Origin or an exact same origin, rejects cross-scheme, cross-host, malformed and port-differing origins, and honours MCP_ALLOWED_ORIGINS with scheme pinning and https normalisation of bare hosts. GET is 405 with Allow: POST, a bad Origin 403, an unknown pre-2026 protocol header 400 naming supported revisions, a missing JSON+SSE Accept 406, malformed JSON 400, an oversized envelope 413 and a notification 202. Every terminating path emits exactly one observation, which carries method, tool, diag, clientInfo, the requested protocol version and a bounded tool answer text only on tools/call. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/mcp/http.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/mcp/http.test.ts))
- unit-test `src/lib/server/mcp/http.test.ts` (1 selected test group) — partially verifies (passed, current) · covers one-factory-both-eras (partly) · claims: server/discover advertises the modern revision with the same capabilities as initialize and caching hints, the cache scope comes from the surface identity, and tools/call results are marked complete. Removed and unknown methods answer 404 / -32601 echoing the id, subscriptions/listen opens no stream, an unsupported modern revision answers -32022 listing modern revisions only, an invalid envelope 400 / -32602, and missing or disagreeing Mcp-* headers 400 / -32020. The legacy tools/list response stays byte-identical: no resultType, caching hints or header rules. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/mcp/http.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/mcp/http.test.ts))
- unit-test `mcp/server.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers registry-sole-validator (partly), throw-generic-error (partly), one-factory-both-eras (partly) · claims: Legacy initialize negotiates 2025-11-25 with tools-only capabilities and instructions, tools/list is byte-identical to TOOLS, an unknown tool is -32602 and never dispatched, ping answers and unknown methods are -32601. Modern server/discover advertises only 2026-07-28 with public caching hints, tools/list and tools/call are marked complete, ping is -32601, an unsupported revision is -32022 and an invalid envelope -32602. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/mcp/server.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/mcp/server.test.ts))
- unit-test `mcp/server.test.ts` (4 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: The registry loads over 100 unique records with tier-consistent invariants and emulation notes, and the graph orders foundations first deterministically. File excerpts refuse absolute, traversal and denylisted paths, accept real repo files with bounded excerpts, and report a start beyond EOF as an actionable error. Tool definitions omit title/annotations/outputSchema, results are text-only, get_pattern returns the full card or lists valid ids, and a registry load failure degrades to isError. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/mcp/server.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/mcp/server.test.ts))
- unit-test `mcp/server.test.ts` (1 selected test group) — partially verifies (passed, current) · covers bundle-digest-gated (partly) · claims: bundleWithProvenance gives the same digest for the same sources and another one after an imported file changes. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/mcp/server.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/mcp/server.test.ts))
- unit-test `src/lib/server/mcp/http.boundary.gate.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers sdk-owns-protocol (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/mcp/http.boundary.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/mcp/http.boundary.gate.test.ts))
- unit-test `src/lib/server/mcp/sdk-interop.test.ts` (1 selected test group) — partially verifies (passed, current) · covers baselines-not-failures (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/mcp/sdk-interop.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/mcp/sdk-interop.test.ts))

## Invariants

- `sdk-owns-protocol` [partially verified] The protocol is the official SDK's; the bridge owns only which tools a surface exposes, how a call reaches the dispatcher and the error hygiene around it — no protocol rule is re-implemented beside the SDK.
- `one-factory-both-eras` [partially verified] Both eras and both transports build their server from one factory over the same registry, so a tool cannot exist in one era or transport and not the other.
- `registry-sole-validator` [partially verified] The registry stays the single argument validator: tools are advertised with their JSON Schema but registered with a pass-through validator, so recovery hints and telemetry diagnostics survive.
- `throw-generic-error` [partially verified] A tool that throws answers a bounded generic error; the exception reaches only the server-side log, never the wire.
- `bundle-digest-gated` [partially verified] The dependency-free container runs a committed bundle whose input digest the gate checks — a source or SDK change cannot ship without rebuilding it.
- `baselines-not-failures` [partially verified] Conformance baselines list only capabilities the server does not advertise or fixture tools it has no reason to expose, per check; a genuine failure is fixed, never baselined.
- `adoption-needs-reason` [not verified] A capability is adopted only on a stable standard the conformance suite checks, a security gap, a measured gain in mcp:bench, or a client that requires it.

## Emulation notes

- Start from mcp/tool-server.ts: it is the whole adaptation layer between a registry and the SDK; pick serveStdio or createMcpHandler per transport.
- On serverless, refuse subscriptions/listen (maxSubscriptions: 0) and serve legacy requests on a stateless transport with JSON responses so no answer streams.
- Pin the SDK exactly and bump it only after the conformance lane and the interop tests hold; keep the conformance lane out of the always-on gate (it needs a running server and the network).
- Before adding Code Mode or tool discovery, extend the benchmark with your own workflows: at v10r's nine tools, discovery beats direct calls with cached definitions only past the crossover `mcp:bench` prints (44 tools in December 2026).
- mcp/tool-server.ts copies alone: outside the SDK its only import is the ToolDef type from pattern-library/query.ts.

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Hosted MCP](/docs/pattern-library/hosted-mcp) — Dual-era serving evolves an MCP endpoint that already exists; any HTTP MCP server the target runs satisfies it.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Part of**

- [Agentic architecture](/docs/pattern-library/agentic-architecture) (conditional)


---

_Machine-readable record: `mcp-protocol-evolution` in `pattern-library/registry.json`._
