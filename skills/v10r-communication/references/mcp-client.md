# MCP client

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** pattern — build it in the target project

**Category:** Agents · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 unscoped · 1 unverified-showcase) · 5/6 invariants verified, 1 partial · **Risk:** high if wired without review — contained by default-write risk, fingerprint pins and the egress guard

Consume external MCP servers with the official TypeScript client: an SSRF-guarded fetch with no token passthrough, bounded listing with fingerprints and drift detection, and a projection into the existing tool catalogue's vocabulary — namespaced names, reach external, user-origin results, and a risk the deployment assigns (write by default; read only for listed, fingerprint-pinned tools). Annotations are recorded as untrusted hints and never lower a risk. Wired to the deskbot through the external-operations domain: an operator-managed peer directory with fingerprint activation, every peer call approval-gated behind a disclosure card, a content screen that refuses secrets and requires a separate authorization for quoted read content, and a persistent execution claim that runs an approval at most once and settles an interrupted call as unknown, never retried.

**When to use:** Use when an assistant should call tools another party operates and you can name and review that peer.

**Capabilities:** mcp client · external tool consumption · tool drift detection · ssrf guard · untrusted tool annotations

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/mcp-client)

**Needs:** required external-api, llm-provider, relational-db

## Avoid when

- The tools are yours — add them to the catalogue instead
- You cannot review and pin the peer's tools — everything stays approval-gated, which may make the peer pointless

## Alternatives

- **@ai-sdk/mcp createMCPClient** — prefer when you are on AI SDK v7 and accept the AI SDK's own protocol implementation instead of the official SDK

## Docs

- `docs/blueprint/ai/mcp-client.md` — Decision, risk policy, guard, validation ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/ai/mcp-client.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/ai/mcp-client.md))
- `docs/blueprint/ai/external-operations.md` — Persistent claim, disclosure authorization, deskbot card, peer administration ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/ai/external-operations.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/ai/external-operations.md))

## Code

- `src/lib/server/ai/mcp-client//` — Peer config, endpoint guard (connect-time pinned), listing, catalogue projection, disclosure, approval binding, approved execution with receipts, AI SDK tool set, peer directory, operation adapter ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/ai/mcp-client/) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/ai/mcp-client/))
- `src/lib/server/external-operations//` — Protocol-neutral contract, content screen, persistent executor ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/external-operations/) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/external-operations/))
- `src/lib/server/db/ai/external-operations.ts` — Claim, dispatch marker, settlement, lease healing as conditional statements ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/ai/external-operations.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/ai/external-operations.ts))
- `src/lib/server/ai/capabilities/external-tools.ts` — Deskbot capability mounting activated peer tools as gated tools ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/capabilities/external-tools.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/capabilities/external-tools.ts))
- `src/lib/server/ai/mcp-client/endpoint-guard.ts` — The guard as used for a peer ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/mcp-client/endpoint-guard.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/mcp-client/endpoint-guard.ts))
- `src/lib/server/http/pinned-fetch.ts` — Connects to the checked address, keeps the name for SNI and certificate ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/pinned-fetch.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/pinned-fetch.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/server/ai/mcp-client/mcp-client.gate.test.ts` (2 selected test groups) — verifies (passed, current) · covers external-user-origin-write (partly), annotations-only-raise · claims: Over every combination of listed/pinned policy and readOnlyHint/destructiveHint/title hints, peerToolRisk never returns view or create and returns read only for a listed and pinned tool. Projected names are unique, match ^mcp_[A-Za-z0-9_]+$, fit MAX_TOOL_NAME_CHARS and never equal a TOOL_MANIFEST name; descriptions start with the external-peer sentence and quote the peer inside an untrusted-content boundary. A tool absent from the operator's allowTools is not projected and is withheld as not_allowed. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/mcp-client/mcp-client.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/mcp-client/mcp-client.gate.test.ts))
- unit-test `src/lib/server/ai/mcp-client/mcp-client.gate.test.ts` (2 selected test groups) — verifies (passed, current) · covers write-only-proposes (partly) · claims: Every projected tool requires approval unless its risk is read, and a read tool's fingerprint equals the pinned one; with no pins every tool requires approval. resultOriginOf reads every mcp_ projected name as user origin. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/mcp-client/mcp-client.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/mcp-client/mcp-client.gate.test.ts))
- unit-test `src/lib/server/ai/mcp-client/peer-interop.test.ts` — partially verifies (passed, current) · covers external-user-origin-write (partly), annotations-only-raise (partly), drift-withheld-until-review (partly) · claims: The client connects to official-SDK peers over loopback HTTP, lists, projects and calls tools, wrapping text results in one untrusted-content element and passing valid structuredContent. Plain http to loopback is refused without the test flag, and loopback is refused without a listed private destination. A poisoned description is truncated, flagged and quoted with exactly one closing untrusted-content tag and no injected markup; a poisoned result is likewise escaped. Oversized results are truncated and flagged, a response past the wire cap fails as response_too_large, schema-violating structuredContent is flagged and dropped, slow calls time out, cancelled calls report cancelled, the per-turn budget stops the fourth call, and a 10 000-tool listing is cut to MAX_PEER_TOOLS and flagged. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/mcp-client/peer-interop.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/mcp-client/peer-interop.test.ts))
- unit-test `src/lib/server/ai/mcp-client/endpoint-guard.test.ts` (2 selected test groups) — verifies (passed, current) · covers no-session-forwarded (partly) · claims: The guarded fetch refuses any origin other than the peer's and refuses to send when the bearer secret reference resolves to nothing. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/mcp-client/endpoint-guard.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/mcp-client/endpoint-guard.test.ts))
- unit-test `src/lib/server/ai/mcp-client/endpoint-guard.test.ts` (8 selected test groups) — verifies (passed, current) · covers egress-pinned · claims: Peer URLs must be https (http only to a loopback literal with the test flag), carry no credentials and use an http scheme. Hostnames resolving to metadata or any private answer are refused unless listed for that exact port (metadata never), and a request opens its socket to the single validated answer, so a rebinding after pre-flight cannot reach a private address. Redirects are errors, bodies past the byte cap fail while read, and a pinned-address TLS request uses the peer name for SNI and Host. Loopback, private, link-local, shared, documentation, benchmarking, reserved, tunnelled (6to4, Teredo) and IPv4-embedding IPv6 addresses are classed non-public; ordinary public addresses are not. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/mcp-client/endpoint-guard.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/mcp-client/endpoint-guard.test.ts))
- unit-test `src/lib/server/ai/mcp-client/approved-call.test.ts` — partially verifies (passed, current) · covers no-session-forwarded (partly) · claims: An approved call runs once and settles as the peer's report (succeeded, sent); a peer-reported error settles failed, sent. Exactly-once across racing executors is the external-operations claim (execution.pglite.test.ts). Execution is refused with nothing sent for argument mismatch, endpoint or peer change, revoked tool, changed operator permissions, contract drift and a tool no longer listed; user and expiry are decided by the proposal door on the database clock. Arguments that fail disclosure are refused before an approval is put in front of a human. A timeout, connection reset or cancellation after the request left is recorded unknown and never re-sent. A DNS flip to a private address between approval and execution fails the call as not_sent with no tools/call reaching the peer (skipped when no self-signed certificate can be made). A peer result echoing the deployment secret is redacted on the read path and the approved call. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/mcp-client/approved-call.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/mcp-client/approved-call.test.ts))
- unit-test `src/lib/server/ai/mcp-client/projection.test.ts` — supports claims only (passed, current; covers no invariant) · claims: peerToolName keeps a provider-safe name that fits and hashes or truncates anything else, deterministically and independent of sibling tools. Name collisions within one peer (forged hashed names, case-only differences, truncated forms) and with reserved names are withheld on every side; reserved names cover every TOOL_MANIFEST tool. projectPeerCatalogue gives distinct names across peers, refuses ids with the separator, duplicate peer ids and mismatched listings, and is order-independent. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/mcp-client/projection.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/mcp-client/projection.test.ts))
- db-test `src/lib/server/external-operations/execution.pglite.test.ts` — supports claims only (passed, current; covers no invariant) · claims: Preparing an operation writes the proposal and its binding pending with zero calls to the (counting fake) adapter. Two executor instances racing one approval put exactly one call on the wire and one receipt message; a crash after dispatch settles unknown/possibly_sent and is never re-executed; a crash before dispatch heals to failed/not_sent. A stranger, an expired approval (database clock), a verification refusal and tampered stored arguments are refused with nothing sent; quoted read content needs a separate authorization. Arguments too large to show whole or carrying a secret are refused before anything is persisted; the card's outgoing document is the exact value whose digest the approval binds and that is sent. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/external-operations/execution.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/external-operations/execution.pglite.test.ts))
- unit-test `src/lib/server/external-operations/content-screen.test.ts` — supports claims only (passed, current; covers no invariant) · claims: screenExternalArguments refuses deployment secret values at any depth, credential-shaped strings and relayed untrusted-content markup, and classifies quotes of read content (from a desk file or another peer) as quotes_read_content naming the source. deploymentSecretValues reads only secret-shaped environment names, and previewExternalArguments keeps every field while bounding length. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/external-operations/content-screen.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/external-operations/content-screen.test.ts))
- db-test `src/lib/server/ai/mcp-client/python-peer.pglite.test.ts` — partially verifies (passed, current) · covers drift-withheld-until-review (partly), write-only-proposes (partly) · claims: Through the operator directory, deskbot capability and approve endpoint, an approved mutation reaches a Python-SDK peer once with a disclosure card, and an approved read's answer lands in the conversation wrapped as untrusted content. A stranger's approval answers 404 and leaves the peer unchanged, a disallowed field is never proposed, and a revoked activation or contract drift refuses at execution with nothing sent. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/mcp-client/python-peer.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/mcp-client/python-peer.pglite.test.ts))
- browser-test `tests/browser/interop-lab.spec.ts` — passed, scope not established (counts for nothing) · scope not established ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/interop-lab.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/interop-lab.spec.ts))
- db-test `src/lib/server/ai/mcp-client/peer-boundary.pglite.test.ts` (1 selected test group) — verifies (passed, current) · covers no-session-forwarded (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/mcp-client/peer-boundary.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/mcp-client/peer-boundary.pglite.test.ts))
- db-test `src/lib/server/ai/mcp-client/peer-boundary.pglite.test.ts` (1 selected test group) — verifies (passed, current) · covers write-only-proposes (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/mcp-client/peer-boundary.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/mcp-client/peer-boundary.pglite.test.ts))
- db-test `src/lib/server/ai/mcp-client/peer-boundary.pglite.test.ts` (1 selected test group) — verifies (passed, current) · covers drift-withheld-until-review ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/mcp-client/peer-boundary.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/mcp-client/peer-boundary.pglite.test.ts))

## Proof

- [`/showcases/interop`](https://www.v10r.dev/showcases/interop) — Agentic Interoperability Lab — each section labels itself live, fixture or recorded

## Invariants

- `external-user-origin-write` [partially verified] Every projected external tool is reach external and resultOrigin user; its risk is write unless an admin listed it read-only and pinned its fingerprint.
- `annotations-only-raise` [verified] Annotations never lower a risk; destructiveHint raises it.
- `drift-withheld-until-review` [verified] A tool whose fingerprint changed, or a new tool, is withheld until an admin reviews it.
- `no-session-forwarded` [verified] No user session or token is forwarded; the only credential sent is the peer's own, by secret reference.
- `write-only-proposes` [verified] Write-risk external tools never contact the peer from the agent loop; they only propose.
- `egress-pinned` [verified] A peer request connects only to an address that was checked for that request: every DNS answer is public or explicitly listed for its port, the socket opens to the checked address with certificate and SNI for the name, and a redirect is an error.

## Emulation notes

- Validate structuredContent yourself with the SDK's validator: the SDK's callTool throws on a mismatch, which would turn a bad peer into a failed turn.
- Give write-risk tools an execute that returns the approval sentinel; a tool with no execute is a client action in the AI SDK.
- Start from peer-tools.ts, projection.ts and peer-call.ts, not the module's index, which also loads a database: 14 files run, 2 more hold types; the package is @modelcontextprotocol/client 2.4, with ai for types only.
- Known gaps in those files: listTools() reads all pages itself, so the page bound does nothing until the client gets listMaxPages; and one validator remembers schemas by $id, so use a new one for each schema.
- Compare projected names without regard to case. Sending at most once needs a stored claim and a mark before the send: external-operations.md.
- To fetch any address a user supplies (webhook, link preview, tool server), take only the egress files: egress-address.ts, pinned-fetch.ts and peer-egress.ts in server/http. Where users, not operators, name the address, list no private exceptions.

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [AI tool manifest and harness split](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/ai-tool-harness.md) — External tools are projected into the existing tool catalogue, not a second registry.
- [Untrusted-content boundary](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/untrusted-content-boundary.md) — Every projected external tool is reach external with user-origin results.
- [Deskbot approval gate](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/deskbot-approval-gate.md) — External operations run only behind an approved proposal.

**Applies (principles to review the work against)**

- [Agent-harness audit lens](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/agent-harness-lens.md) — Records that add or move an agent-harness primitive (loop, context, policy, tools) are audited with the lens, so each primitive has exactly one owning slice.
- [Secure by Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/secure-by-design.md) — Records that add a connection, a secret, an endpoint or stored personal data answer its seven questions in order, and write down an answer that does not hold.

**Assumes (platform conventions in scope)**

- [Multi-client core](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/multi-client-core.md) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).

**Part of**

- [Agentic architecture](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/agentic-architecture.md) (conditional)


---

_Machine-readable record: `mcp-client` in `pattern-library/registry.json`._
