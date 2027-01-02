# Agentic architecture

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** pattern — build it in the target project

**Category:** Architecture & Request Pipeline · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 unscoped · 1 unverified-showcase) · 0/4 invariants verified, 4 partial · **Risk:** medium — many young standards; contained because each is an optional adapter with its own gate

How an application becomes AI-accessible, AI-interactive and AI-adaptive without a second architecture per standard: the tool catalogue, orchestrator, approval gate, untrusted-content boundary and turn trace stay authoritative, and MCP, A2A, AG-UI, A2UI, WebMCP, Agent Skills and OpenTelemetry are adapters that translate into them and never decide. A living matrix grades every technology (upstream, SDK and implementation maturity kept apart) with an adoption decision and a reassessment trigger.

**When to use:** Use when deciding which agentic standards an application should speak, and how, without accumulating runtimes: before adopting a protocol, framework or generative-UI format.

**Capabilities:** agentic architecture · interoperability adapters · technology assessment matrix · risk by effect · protocol adoption decisions

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/agentic-architecture)

**Needs:** required llm-provider (via agent-actions, ai-surfaces, ai-tool-harness, deskbot-approval-gate, untrusted-content-boundary), relational-db (via deskbot-approval-gate, durable-step-execution, turn-trace) · conditional external-api (when the application serves a specialist agent or delegates to other agents over A2A; or when the assistant consumes tools from external MCP servers; via agent-to-agent, mcp-client), key-value-store (when more than one instance serves and each cap must hold globally: only the shared store counts a key across instances; the in-process fallback bounds it per instance, so a caller spread over N instances can get up to N × max per window and the application serves its tools to MCP clients; via rate-limiting)

## Avoid when

- The application has no agent and no external agent callers — none of the doors buys anything
- You want one framework to own the agent loop end to end — adopt that framework instead of adapting to it

## Alternatives

- **Adopt an agent framework (Mastra, LangGraph, Google ADK) as the runtime because it already speaks the protocols** — prefer when you have no existing tool catalogue, approval model or trace, and accept the framework's
- **Integrate each standard on its own terms** — prefer when a one-off prototype that will not grow a second standard

## Docs

- `docs/blueprint/architecture/agentic-architecture/README.md` — Conceptual model, domains, topology ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/architecture/agentic-architecture/README.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/architecture/agentic-architecture/README.md))
- `docs/blueprint/architecture/agentic-architecture/matrix.md` — The technology matrix ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/architecture/agentic-architecture/matrix.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/architecture/agentic-architecture/matrix.md))
- `docs/blueprint/architecture/agentic-architecture/decision-record.md` — Decisions AA1–AA14 ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/architecture/agentic-architecture/decision-record.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/architecture/agentic-architecture/decision-record.md))
- `docs/blueprint/architecture/agentic-architecture/security.md` — One trust model across every door ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/architecture/agentic-architecture/security.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/architecture/agentic-architecture/security.md))

## Code

- `src/lib/server/http/egress-address.ts` — The one SSRF address policy every outbound peer client shares ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/egress-address.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/egress-address.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/server/ai/mcp-client/mcp-client.gate.test.ts` — partially verifies (passed, current) · covers doors-end-in-existing (partly), hints-only-raise-risk (partly), remote-answer-is-claim (partly) · claims: Every projected MCP tool is reach external, resultOrigin user, executor server, mcp_-namespaced and approval-gated unless listed read-only and pinned, and a gated tool's AI SDK execute never touches the peer client. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/mcp-client/mcp-client.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/mcp-client/mcp-client.gate.test.ts))
- unit-test `src/lib/generative-ui/generative-ui.gate.test.ts` — supports claims only (passed, current; covers no invariant) · claims: The generative UI sources (more than ten files) never import lit, lit-registering @a2ui/web_core barrels, the basic catalog or a framework renderer, and @a2ui/agent appears only under src/lib/server or scripts. The lazy generative-surface entry points reach no @a2ui/ module through static runtime imports. No generative UI .svelte file uses {@html}, and the catalog's Text schema is an app zod 3 ZodType that rejects an unknown onClick key. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/generative-ui/generative-ui.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/generative-ui/generative-ui.gate.test.ts))
- unit-test `src/lib/client-actions/webmcp.test.ts` — partially verifies (passed, current) · covers doors-end-in-existing (partly), hints-only-raise-risk (partly) · claims: WebMCP publishes only consented read/view actions, refuses destructive, unknown-risk and unscoped actions, and enforces a per-minute call budget. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/client-actions/webmcp.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/client-actions/webmcp.test.ts))
- browser-test `tests/browser/interop-lab.spec.ts` — passed, scope not established (counts for nothing) · scope not established ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/interop-lab.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/interop-lab.spec.ts))
- unit-test `src/lib/server/ai/agentic-doors.gate.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers doors-end-in-existing (partly), maturity-graded-separately (partly) · claims: Each scanned door imports the mechanism it ends in, and the technology matrix keeps upstream, SDK and implementation maturity in separate, filled columns. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/agentic-doors.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/agentic-doors.gate.test.ts))
- unit-test `src/lib/server/a2a/external-adapter.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers remote-answer-is-claim (partly) · claims: An approved delegation runs once and its answer comes back as unverified, untrusted content; an answer that fails validation never becomes a report. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/a2a/external-adapter.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/a2a/external-adapter.test.ts))
- db-test `src/routes/api/ai/approval-authority.pglite.test.ts` (1 selected test group) — partially verifies (passed, current) · covers remote-answer-is-claim (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/ai/approval-authority.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/ai/approval-authority.pglite.test.ts))

## Proof

- [`/showcases/interop`](https://www.v10r.dev/showcases/interop) — Agentic Interoperability Lab — each section labels itself live, fixture or recorded

## Invariants

- `doors-end-in-existing` [partially verified] No standard gets its own tool registry, orchestrator, permission system or trace; every door ends in an existing mechanism.
- `hints-only-raise-risk` [partially verified] Risk is assigned by the application from what an operation does; a protocol hint (annotation, skill tag, button, frontend-tool declaration) may raise a risk, never lower it.
- `remote-answer-is-claim` [partially verified] A remote agent's or external tool's answer is a claim: validated, bounded, wrapped as untrusted content, never an authorization input and never shown as verified.
- `maturity-graded-separately` [partially verified] Upstream maturity, SDK maturity and implementation maturity are recorded separately; an experiment is never graded proven.

## Emulation notes

- Start from your catalogue and approval model, not from the protocols: list which existing mechanism each door would end in before installing anything.
- Keep one living matrix with a reassessment trigger per row; review it on a schedule, not by automation.
- Extract a shared module only when two doors have actually implemented the same responsibility (here: the egress address policy).

## Relationships

**Composes (constituents of its solution)**

- [Agent actions](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/agent-actions.md) — required: The tool catalogue with risk and executor is the authoritative door every standard ends in.
- [Untrusted-content boundary](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/untrusted-content-boundary.md) — required: A remote agent's or external tool's answer is a claim: it reaches the model only as untrusted content.
- [Turn trace and turn graph](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/turn-trace.md) — required: The turn trace is the one authoritative record of what a turn did; telemetry exports are projections of it.
- [MCP protocol evolution](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/mcp-protocol-evolution.md) — conditional when the application serves its tools to MCP clients: MCP is one adapter onto the tool catalogue; when the application speaks it, it must serve both protocol eras from one registry.
- [MCP client](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/mcp-client.md) — conditional when the assistant consumes tools from external MCP servers: External MCP tools are projected into the existing catalogue with deployment-assigned risk, never a second registry.
- [Agent to agent](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/agent-to-agent.md) — conditional when the application serves a specialist agent or delegates to other agents over A2A: A2A is an adapter: delegation is an approval-gated external operation and every answer is a claim.
- [AG-UI endpoint over the turn stream](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/ag-ui-endpoint.md) — conditional when AG-UI clients must drive the agent: AG-UI is served by the same orchestrator turn under a deny-by-default export policy, not a second runtime.
- [Generative UI](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/generative-ui.md) — conditional when the model composes interface as data: Generated interface is data from a closed catalogue rendered by the app’s own components; a press is never an approval.
- [Agent Skills generated from the pattern registry](agent-skills.md) — conditional when the application's knowledge must reach agent products that load Agent Skills: Agent Skills are a generated projection of the canonical registry, never a hand-maintained copy.
- [WebMCP publication of client actions](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/webmcp.md) — optional when the visitor's browser offers its own agent: Progressive enhancement: existing client-action contracts are published to the browser agent; nothing depends on it.
- [Turn trace as OpenTelemetry GenAI spans](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/agent-observability.md) — optional when turns should also appear in an OpenTelemetry backend: A lossy, exporter-neutral projection of the turn trace; the trace stays the audit record.
- [MCP App provider](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/mcp-app-provider.md) — optional when an MCP host should render an interactive View beside a tool answer: The text answer is complete on its own; the View only adds interaction.

**Assumes (platform conventions in scope)**

- [Multi-client core](multi-client-core.md) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).


---

_Machine-readable record: `agentic-architecture` in `pattern-library/registry.json`._
