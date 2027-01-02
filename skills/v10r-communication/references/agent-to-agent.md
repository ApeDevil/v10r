# Agent to agent

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** pattern — build it in the target project

**Category:** Agents · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 unscoped · 1 stale · 1 unverified-showcase) · 1/5 invariants verified, 4 partial · **Risk:** medium — public endpoint, deterministic and stateless; delegation is approval-gated and stays off until an operator lists a peer

Serve a specialist agent over A2A 1.0 with the official JS SDK behind a SvelteKit route (agent card, JSON-RPC, SSE) and delegate to independently implemented agents through an allowlisted client on the shared pinned peer egress that types every answer as a claim. Assistant-driven delegation is an approval-gated external operation: operator-listed peers, a disclosure of what is sent to whom, a binding over the agent card, budgets and depth one, cancellation of the remote task on timeout or abort. The served skills run deterministic architecture checks, so tasks cost no model quota and complete inside the request.

**When to use:** Use when an evaluation belongs to an independently operated agent (another team, language or framework), or when your own specialist should be callable by such agents.

**Capabilities:** a2a server · a2a client · agent card · remote delegation · assistant-driven delegation · cross-language interop

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/agent-to-agent)

**Needs:** required external-api, llm-provider (via ai-surfaces, ai-tool-harness, deskbot-approval-gate, untrusted-content-boundary), relational-db

## Avoid when

- The specialist lives in your own runtime — use a capability or sub-agent
- Both ends are yours with a fixed contract — call a service API

## Alternatives

- **Agent exposed as an MCP tool** — prefer when callers are coding agents that already speak MCP and the work is one short call
- **Direct service-to-service API** — prefer when you own both sides and the contract is fixed

## Docs

- `docs/blueprint/ai/agent-to-agent.md` — When A2A, server and client decisions, interop evidence ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/ai/agent-to-agent.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/ai/agent-to-agent.md))

## Code

- `src/lib/server/a2a//` — Agent card, executor, HTTP adapter, peer policy, delegation, the external-operations adapter ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/a2a/) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/a2a/))
- `src/lib/server/http/peer-egress.ts` — The secured outbound fetch shared with the MCP client (pinning, header hygiene, no redirects, byte cap) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/peer-egress.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/peer-egress.ts))
- `src/lib/server/ai/capabilities/agent-delegation.ts` — The deskbot capability that mounts delegate_architecture_review behind the external-operations approval door ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/capabilities/agent-delegation.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/capabilities/agent-delegation.ts))
- `scripts/a2a/peer/performance_agent.py` — The independently implemented Python peer ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/a2a/peer/performance_agent.py) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/a2a/peer/performance_agent.py))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/server/a2a/http.adapter.test.ts` (1 selected test group) — partially verifies (passed, current) · covers no-shared-task-store (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/a2a/http.adapter.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/a2a/http.adapter.test.ts))
- unit-test `src/lib/server/a2a/http.adapter.test.ts` (4 selected test groups) — partially verifies (passed, current) · covers no-shared-task-store (partly) · claims: The Agent Card carries the A2A 1.0 interface and both skills with no kind discriminators, and SendMessage returns deterministic findings equal to checkArchitecture (or checkSecurity for the security skill). Invalid models, unknown skills, text-only and over-many parts are rejected; unknown method, malformed JSON, missing A2A-Version, oversized body (413) and non-JSON content type are refused. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/a2a/http.adapter.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/a2a/http.adapter.test.ts))
- unit-test `src/lib/server/a2a/delegate.test.ts` (2 selected test groups) — verifies (passed, current) · covers remote-answer-is-claim ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/a2a/delegate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/a2a/delegate.test.ts))
- unit-test `src/lib/server/a2a/delegate.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers pinned-allowlisted-egress (partly) · claims: Only the operator bearer is sent, and an unset secret reference refuses before sending. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/a2a/delegate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/a2a/delegate.test.ts))
- unit-test `src/lib/server/a2a/delegate.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: Deadlines and aborts report delivery (not_sent / possibly_sent / sent) and cancellation (no_task / confirmed / not_confirmed), and a stalled streaming task gets CancelTask. Oversized responses, wrong envelopes, too many findings, a message instead of a task, and a card whose digest changed since approval are refused. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/a2a/delegate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/a2a/delegate.test.ts))
- unit-test `src/lib/server/a2a/external-adapter.test.ts` (3 selected test groups) — partially verifies (passed, current) · covers approved-listed-delegation (partly), remote-answer-is-claim (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/a2a/external-adapter.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/a2a/external-adapter.test.ts))
- unit-test `src/lib/server/a2a/external-adapter.test.ts` (1 selected test group) — partially verifies (passed, current) · covers approved-listed-delegation (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/a2a/external-adapter.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/a2a/external-adapter.test.ts))
- unit-test `src/lib/server/a2a/external-adapter.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: A peer rejection or invalid result is a failed, sent operation (never a claim), a timeout after the send is unknown/possibly_sent and not retried, and an abort reaches the peer call. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/a2a/external-adapter.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/a2a/external-adapter.test.ts))
- unit-test `src/lib/server/http/peer-egress.test.ts` — partially verifies (passed, current) · covers pinned-allowlisted-egress (partly) · claims: The caller's cookie, authorization and proxy-authorization are stripped and only the peer credential is sent. Bodies past the cap are refused (declared) or error mid-stream (streamed), and an already-aborted signal refuses with requestSent false. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/peer-egress.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/peer-egress.test.ts))
- browser-test `tests/browser/interop-lab.spec.ts` — passed, scope not established (counts for nothing) · scope not established ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/interop-lab.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/interop-lab.spec.ts))
- live-check `https://www.v10r.dev/.well-known/agent-card.json` — passed on a deployment, not current proof for this code · claims: The deployed agent card is served as JSON with a name, a version, an interface URL and at least one skill. ([live](https://www.v10r.dev/.well-known/agent-card.json))
- unit-test `src/lib/server/a2a/http.adapter.test.ts` (1 selected test group) — partially verifies (passed, current) · covers served-skill-no-delegation (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/a2a/http.adapter.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/a2a/http.adapter.test.ts))
- db-test `src/routes/api/ai/approval-authority.pglite.test.ts` (1 selected test group) — partially verifies (passed, current) · covers approved-listed-delegation (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/ai/approval-authority.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/ai/approval-authority.pglite.test.ts))

## Proof

- [`/showcases/interop`](https://www.v10r.dev/showcases/interop) — Agentic Interoperability Lab — each section labels itself live, fixture or recorded

## Invariants

- `remote-answer-is-claim` [verified] A remote answer is a claim: verified is always false, findings are rebuilt from known fields, malformed entries are dropped and counted.
- `no-shared-task-store` [partially verified] No task store is shared between requests; every served task completes inside its request.
- `pinned-allowlisted-egress` [partially verified] Every outbound URL, including the interface a card names, passes the allowlist and is connected to by its pinned, validated address; redirects are refused.
- `approved-listed-delegation` [partially verified] The assistant delegates only to an operator-listed peer, only after a human approves the disclosed operation, at most once per approval, and never from a delegated turn.
- `served-skill-no-delegation` [partially verified] The served skill never delegates further.

## Emulation notes

- Do not use the SDK's default client factory if you guard fetch: it adds a REST transport on the global fetch.
- Pull the first stream frame before committing to SSE, as the SDK's own Express handler does, so an immediate error becomes a JSON-RPC error response.
- Stream when the card offers it: the first event names the remote task, which is what makes CancelTask possible after a timeout.

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Untrusted-content boundary](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/untrusted-content-boundary.md) — A remote agent’s answer is a claim, typed and wrapped as untrusted content.
- [Deskbot approval gate](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/deskbot-approval-gate.md) — Assistant-driven delegation is an approval-gated external operation.

**References (context only, never a step)**

- [Architecture Engineering](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/architecture-engineering.md) — The served specialist skills run the architecture engine's deterministic checks: v10r's example workload, not a prerequisite.

**Applies (principles to review the work against)**

- [Secure by Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/secure-by-design.md) — Records that add a connection, a secret, an endpoint or stored personal data answer its seven questions in order, and write down an answer that does not hold.

**Assumes (platform conventions in scope)**

- [Multi-client core](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/multi-client-core.md) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).

**Part of**

- [Agentic architecture](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/agentic-architecture.md) (conditional)


---

_Machine-readable record: `agent-to-agent` in `pattern-library/registry.json`._
