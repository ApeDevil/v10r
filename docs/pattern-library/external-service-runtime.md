---
title: "External service runtime"
description: "Connects a separate service, written in another language, to the app safely."
category: "Services"
---

# External service runtime

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Services · **Tier:** deep · **Maturity (derived):** demonstrated (health: 5 not-run · 1 stale · 1 unverified-showcase) · 0/11 invariants verified, 8 partial · **Risk:** medium — a second deployable with its own credential, uptime and cost surface; the static bearer is shared and replayable (rotation without downtime is supported); running on Render Free (Frankfurt) and verified end to end from production, where a sleeping service misses the normal 8 s budget (the wake check exists for it); cold-start duration, warm hosted percentiles and Render's proxy behaviour at the 5 s idle close are not yet measured

A separately deployed service — reference: the Rust/Axum runtime lab, an order-rules engine, in its own OCI container — is reached only through one server-only service client: a code-generated OpenAPI contract with generated TS types and drift-checked runtime mirrors, service-enforced bearer auth, request deadlines, one failure kind per cause, request ids and a Server-Timing split. Hardened by measurement: non-blocking stdout logging, SERVICE_TOKEN_PREVIOUS rotation, a 16 KiB head cap, a contract release record with skew diagnosis, cargo-deny, and a 0.1 CPU benchmark profile. Verified locally (container, real client, showcase, controlled lab) and in production on Render Free Frankfurt (end to end, failure paths measured); hosted cold-start and warm percentiles are still unmeasured.

**When to use:** Use when one responsibility needs its own runtime, release cadence or resource profile — a CPU-heavy engine, a component another product also calls, a language-specific library — and the app must keep working when that process is down.

**Capabilities:** external service · separately deployed backend · service boundary · api contract · openapi type generation · server-to-server authentication · container deployment

[Explore its composition, dependencies, evidence and adoption plan](/ontology/external-service-runtime)

**Needs:** required container-host · conditional key-value-store (when breaker state must be shared across instances; via resilience-policy)

## Avoid when

- The work fits a #lib/server/[domain]/ module — a second deployable doubles what can be down, drift or leak
- The motive is the speed of a small computation — the boundary costs ~1 ms on loopback and tens of ms across a network, before any cold start
- The browser must call the service directly — that puts the credential or an open endpoint within every visitor's reach

## Alternatives

- **A framework-free domain module inside the app (multi-client-core)** — prefer when the work runs fine in the app's own runtime and has no separate release, scaling or ownership need
- **Rust compiled to wasm and run in the browser (wasm-compute-kernel)** — prefer when the work is compute-dense over the user's own data and needs no secret, server state or second host
- **OIDC workload identity (e.g. Vercel OIDC tokens verified against JWKS) or HMAC request signing instead of a static bearer** — prefer when the caller credential must not be a shared static secret, or requests must resist replay

## Docs

- [docs/blueprint/architecture/external-service.md](/docs/blueprint/architecture/external-service) — The pattern: contract chain, adapter guarantees, security model, failure model, container, measurements ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/architecture/external-service.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/architecture/external-service.md))
- [docs/blueprint/architecture/external-service.md#evolving-the-contract](/docs/blueprint/architecture/external-service) — Release names the contract, append-only release record, expand/contract deploy order, contract skew as a diagnosis ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/architecture/external-service.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/architecture/external-service.md))
- [docs/blueprint/architecture/external-service.md#logging-never-stops-the-service](/docs/blueprint/architecture/external-service) — Why println! is a dependency on the log reader, and the measured no-wake, timed-drain writer ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/architecture/external-service.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/architecture/external-service.md))
- [docs/blueprint/architecture/external-service.md#rotating-the-credential](/docs/blueprint/architecture/external-service) — Zero-downtime bearer rotation with SERVICE_TOKEN_PREVIOUS (the key ring's _PREVIOUS convention), OWASP API Top 10 mapping, when to move to OIDC ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/architecture/external-service.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/architecture/external-service.md))
- [docs/blueprint/architecture/external-service.md#hosting-on-render](/docs/blueprint/architecture/external-service) — Exact Render Free setup (deployed 2026-10-23), cost and security checklists, hosted-verification steps and production figures ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/architecture/external-service.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/architecture/external-service.md))

## Code

- `services/runtime-lab/` — The reference service: own lockfile, toolchain pin, Containerfile, render.yaml ([GitHub](https://github.com/ApeDevil/v10r/tree/main/services/runtime-lab) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/services/runtime-lab))
- `services/runtime-lab/src/order.rs` — The service's domain — pure order-lifecycle rules, no HTTP ([GitHub](https://github.com/ApeDevil/v10r/blob/main/services/runtime-lab/src/order.rs) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/services/runtime-lab/src/order.rs))
- `services/runtime-lab/src/contract.rs` — Wire types + OpenAPI document — the API's single authority ([GitHub](https://github.com/ApeDevil/v10r/blob/main/services/runtime-lab/src/contract.rs) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/services/runtime-lab/src/contract.rs))
- `services/runtime-lab/src/http.rs` — Bearer auth (current + previous credential, both compared), body limit, request timeout, request id, Server-Timing, access log ([GitHub](https://github.com/ApeDevil/v10r/blob/main/services/runtime-lab/src/http.rs) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/services/runtime-lab/src/http.rs))
- `services/runtime-lab/src/main.rs` — Accept loop: header-read timeout, 16 KiB head cap, connection cap, graceful drain, worker count logged ([GitHub](https://github.com/ApeDevil/v10r/blob/main/services/runtime-lab/src/main.rs) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/services/runtime-lab/src/main.rs))
- `services/runtime-lab/src/log.rs` — The one log writer: bounded buffer, never blocks or wakes on the request path, drop-and-count, bounded exit flush ([GitHub](https://github.com/ApeDevil/v10r/blob/main/services/runtime-lab/src/log.rs) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/services/runtime-lab/src/log.rs))
- `services/runtime-lab/src/config.rs` — Fail-closed credential and bind configuration; optional SERVICE_TOKEN_PREVIOUS held to the same rules ([GitHub](https://github.com/ApeDevil/v10r/blob/main/services/runtime-lab/src/config.rs) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/services/runtime-lab/src/config.rs))
- `services/runtime-lab/contract-releases.json` — Append-only release → contract digest record; a patch never changes the contract ([GitHub](https://github.com/ApeDevil/v10r/blob/main/services/runtime-lab/contract-releases.json) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/services/runtime-lab/contract-releases.json))
- `services/runtime-lab/deny.toml` — cargo-deny policy: advisories, license allowlist, crates.io-only sources ([GitHub](https://github.com/ApeDevil/v10r/blob/main/services/runtime-lab/deny.toml) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/services/runtime-lab/deny.toml))
- `services/runtime-lab/openapi.json` — The generated contract, committed ([GitHub](https://github.com/ApeDevil/v10r/blob/main/services/runtime-lab/openapi.json) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/services/runtime-lab/openapi.json))
- `services/runtime-lab/Containerfile` — One distroless nonroot image for Podman and Render ([GitHub](https://github.com/ApeDevil/v10r/blob/main/services/runtime-lab/Containerfile) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/services/runtime-lab/Containerfile))
- `src/lib/server/showcases/external-service/client.ts` — callService — deadline, bounded read, validation, classification, retry policy ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/showcases/external-service/client.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/showcases/external-service/client.ts))
- `src/lib/server/showcases/external-service/contract.ts` — valibot mirrors pinned to the generated types + contractDrift() ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/showcases/external-service/contract.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/showcases/external-service/contract.ts))
- `src/lib/server/showcases/external-service/contract-skew.ts` — contractSkew(): a running service's release against CONTRACT_RELEASE — a diagnosis, never a gate ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/showcases/external-service/contract-skew.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/showcases/external-service/contract-skew.ts))
- `src/lib/server/showcases/external-service/targets.ts` — Server-fixed targets: origin-only URLs, TLS off private hosts, credential rules ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/showcases/external-service/targets.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/showcases/external-service/targets.ts))
- `src/lib/server/showcases/external-service/targets.adapter.ts` — The one environment read ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/showcases/external-service/targets.adapter.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/showcases/external-service/targets.adapter.ts))
- `src/lib/showcases/external-service/types.ts` — Page-safe vocabulary and the public projection of a call ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/showcases/external-service/types.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/showcases/external-service/types.ts))
- `scripts/external-service/generate-contract.ts` — openapi.json → TypeScript types and CONTRACT_RELEASE; appends to the release record (canonical contract digest), refusing a release that breaks the rule ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/external-service/generate-contract.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/external-service/generate-contract.ts))
- `scripts/external-service/check.sh` — Rust gate + freshness manifest, outside validate ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/external-service/check.sh) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/external-service/check.sh))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/server/showcases/external-service/client.test.ts` (1 selected test group) — partially verifies (passed, current) · covers service-checked-bearer (partly), mirrors-pinned-to-spec (partly) · claims: callService sends a caller's well-formed request id and replaces a hostile one (space, CRLF, 65 chars) with a generated id that is what it sends. callService splits the service's Server-Timing app duration from round trip and client time, and posts the validated request body as JSON. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/showcases/external-service/client.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/showcases/external-service/client.test.ts))
- unit-test `src/lib/server/showcases/external-service/client.test.ts` (1 selected test group) — partially verifies (passed, current) · covers deadline-one-failure-kind (partly), mirrors-pinned-to-spec (partly) · claims: Classified HTTP errors carry a fixed message that does not echo upstream detail, a 400 validation message is passed on bounded to 240 chars, and a redirect is not followed with the credential. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/showcases/external-service/client.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/showcases/external-service/client.test.ts))
- unit-test `src/lib/server/showcases/external-service/client.test.ts` (1 selected test group) — partially verifies (passed, current) · covers no-secret-in-output (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/showcases/external-service/client.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/showcases/external-service/client.test.ts))
- unit-test `src/lib/server/showcases/external-service/contract.test.ts` — partially verifies (passed, current) · covers mirrors-pinned-to-spec (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/showcases/external-service/contract.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/showcases/external-service/contract.test.ts))
- unit-test `src/lib/server/showcases/external-service/contract-freshness.test.ts` — partially verifies (passed, current) · covers wire-types-authority (partly), release-names-contract (partly) · claims: check-manifest.json hashes every crate source file, the build definition (Cargo.lock/toml, Containerfile, .dockerignore, toolchain) and check.sh, stamps the CHECKS check.sh declares (fmt, clippy -D warnings, cargo test --locked), and every hashed file is unchanged. One Rust builder image digest and one toolchain channel are pinned across the wasm build, the Containerfile, check.sh and audit.sh. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/showcases/external-service/contract-freshness.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/showcases/external-service/contract-freshness.test.ts))
- unit-test `src/lib/server/showcases/external-service/contract-skew.test.ts` — partially verifies (passed, current) · covers release-names-contract (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/showcases/external-service/contract-skew.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/showcases/external-service/contract-skew.test.ts))
- unit-test `src/lib/server/showcases/external-service/config.test.ts` — supports claims only (passed, current; covers no invariant) · claims: The lab's limiter policy refuses while the limiter store is slow, and counts up to the cap per instance when it fails or is absent. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/showcases/external-service/config.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/showcases/external-service/config.test.ts))
- workflow-run `services/runtime-lab/src/log.rs` — not executed · covers logging-never-blocks (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/services/runtime-lab/src/log.rs) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/services/runtime-lab/src/log.rs))
- browser-test `tests/browser/external-service.spec.ts` — stale · claims: On /showcases/external-service a 504 HTML page, a 500 error result and a 303 redirect from the check action are each reported with their HTTP status, the spinner clears, the URL stays and the history keeps its rows. An aborted action request is reported as never getting an answer with no status spinner left, and the next successful check clears the notice and adds a history row. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/external-service.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/external-service.spec.ts))
- unit-test `src/lib/server/showcases/external-service/isolation.gate.test.ts` — partially verifies (passed, current) · covers service-optional (partly), no-secret-in-output (partly) · claims: The lab's .svelte files import neither Paraglide messages nor labels.ts as values, so per-locale message modules are not shipped to the client. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/showcases/external-service/isolation.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/showcases/external-service/isolation.gate.test.ts))
- unit-test `src/lib/server/showcases/external-service/targets.test.ts` — partially verifies (passed, current) · covers no-secret-in-output (partly) · claims: resolveServiceTarget treats an absent target as unconfigured, accepts origin-only URLs and refuses incomplete, non-URL, non-http(s), path/query/userinfo-bearing URLs and short, non-printable or space-containing tokens. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/showcases/external-service/targets.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/showcases/external-service/targets.test.ts))
- workflow-run `scripts/external-service/smoke.sh` — not executed · covers service-checked-bearer (partly), service-bounds-callers (partly), rotation-without-gap (partly), no-secret-in-output (partly), logging-never-blocks (partly) · claims: The image runs as non-root and serves on $PORT with a read-only root, all capabilities dropped and no-new-privileges. evaluate answers accepted and a domain refusal for the two smoke inputs, out-of-bounds input gets 400, a request id is echoed, and startup logs the Tokio worker count. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/external-service/smoke.sh) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/external-service/smoke.sh))
- workflow-run `scripts/external-service/verify.ts` — not executed · covers service-checked-bearer (partly), deadline-one-failure-kind (partly) · claims: Through the real client, an unvalidated invalid request gets 400 from the service, a ~10 KiB body gets 413, the client rejects invalid input without sending, and every evaluation preset gets its stated outcome. It measures (prints) cold-start, warm-series round trip and service time percentiles and calls after idle gaps; only success counts are checked, no latency bound. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/external-service/verify.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/external-service/verify.ts))
- measurement `scripts/external-service/bench.sh` — not executed · claims: It runs the image under --cpus 0.1 --memory 512m and runs verify.ts against it, printing start time and memory; its only pass/fail is verify.ts's checks. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/external-service/bench.sh) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/external-service/bench.sh))
- workflow-run `scripts/external-service/audit.sh` — not executed · claims: cargo-deny checks advisories, bans, licenses and sources of the crate against deny.toml and fails the script on a violation. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/external-service/audit.sh) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/external-service/audit.sh))
- unit-test `src/lib/server/showcases/external-service/service-outage.test.ts` (1 selected test group) — partially verifies (passed, current) · covers deadline-one-failure-kind (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/showcases/external-service/service-outage.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/showcases/external-service/service-outage.test.ts))
- unit-test `src/lib/server/showcases/external-service/isolation.gate.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers browser-never-calls (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/showcases/external-service/isolation.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/showcases/external-service/isolation.gate.test.ts))

## Proof

- [`/showcases/external-service`](/showcases/external-service)

## Invariants

- `browser-never-calls` [partially verified] The browser never calls the service: pages post ids from closed lists (target, preset, drill, patience) and the server owns every URL, credential and request body — no proxy, no CORS
- `wire-types-authority` [partially verified] The service's wire types are the contract's only authority: openapi.json is generated from them, tested against the serializer's real behaviour in both directions, and the TS types are generated from it
- `mirrors-pinned-to-spec` [partially verified] Runtime validation mirrors are pinned to the generated types at compile time and compared with the spec at test time — every modelled keyword, unknown keywords reported; the client's operation table is pinned to the spec's paths; requests validate closed, responses open
- `service-checked-bearer` [partially verified] Functional routes require the bearer credential checked by the service itself, in constant time; the service refuses to start without a printable credential of at least 32 characters; liveness is public, gets no credential, and says only 'live'
- `deadline-one-failure-kind` [partially verified] Every call runs inside the request deadline with a bounded response read and ends in exactly one failure kind; only operations declared idempotent are retried, once, and only when no response arrived
- `service-bounds-callers` [not verified] The service bounds what callers can make it hold: request heads must complete in 5 s (idle connections close too) and stay under 16 KiB, connections are capped, and anything it logs from a request is clipped by characters
- `logging-never-blocks` [not verified] Logging never holds up the request path: each line is appended to a bounded buffer it never waits on or wakes, a full buffer drops and counts, and shutdown waits for logs at most 1 s
- `rotation-without-gap` [not verified] A credential rotates without a refusal window: the service also accepts SERVICE_TOKEN_PREVIOUS, held to the same rules and never equal to the current one, compared on every request
- `release-names-contract` [partially verified] A release names its contract: a contract change without a version bump, or a patch release that changes the contract, is refused by the gate; skew between the running service and the app is reported as a diagnosis only
- `no-secret-in-output` [partially verified] Credentials and origins appear in no result, log line or error message; the environment is read in one server-only module; plain http carries the credential only to private hosts
- `service-optional` [partially verified] The service is optional: one importer, configuration resolved per call, no network work on page load; neither the service nor the client has fault-injection switches

## Emulation notes

- Give the service its own directory, lockfile, toolchain pin and container definition, and build with that directory as the context — not the repository root.
- In a product the service client is a domain named for the service (client, contract, targets, targets.adapter, config); v10r's lab.ts and presets.ts are demo code — do not copy them.
- Generate the spec from the service's types and snapshot it; then test the spec against the serializer in both directions — schema generators read attributes, not behaviour (utoipa ignored serde's rename_all_fields and left tagged-enum variants open here).
- Prove the drift check by breaking the spec on purpose and asserting where the drift is reported; make it fail on keywords it does not model — a check that silently skips what it cannot read lets the novel break through.
- Keep Rust out of the JS gate with a freshness manifest written only when fmt, clippy and tests pass, from hashes taken before they ran, covering the check script itself.
- Truncate anything caller-controlled by characters, never bytes, and give the server a header-read timeout — both were real holes in the first version of this service.
- Measure the boundary three ways — round trip, the service's own Server-Timing, client overhead — and read the process uptime to recognise a cold start; never claim a language is faster from these numbers.
- A breaker fights a free host's cold start (it keeps refusing after the host wakes); add one only for an always-on service.
- The log reader is a dependency: println! blocks a worker on a full pipe and panics on a closed one. Write through a bounded buffer one thread drains — and on a fractional CPU do not wake that thread per line: measured at 0.1 CPU, the wake-up cost a fifth of throughput, a 20 ms timed drain beat println! itself.
- Measure under the host's envelope (a cgroup CPU quota and memory limit), not only on a workstation: Tokio sized itself to the quota (1 worker) and throttling, not the service, set the tail.
- Release-profile tuning (LTO, codegen-units=1, panic=abort) bought 7 µs per call and cost twice the build minutes here; panic=abort would turn a handler panic into a crash. Leave it unless the service is CPU-bound.
- Additive is directional: with responses read open, deploy the service before the app that relies on what it adds; expand, migrate, contract for anything that removes. Response enum values are the exception: a reader that validates them strictly turns a new value into a breaking change.
- Hash the contract, not the document: drop prose and sort keys before digesting, or every doc-comment edit and generator upgrade reads as a contract change.
- Give the costliest public action its own, smaller rate-limit buckets: here a wake check holds a function and the free host for up to 75 s.
- timed_out, unreachable (a reset after the request left) and a cut-off answer leave the outcome unknown: a non-idempotent operation needs a key the service deduplicates on, or a read that settles it, before anyone retries.
- When you copy the client, import retryWithin from resilience/retry.ts: the resilience barrel also loads the breaker, and with it Redis and SvelteKit's environment module.

## Relationships

**Composes (constituents of its solution)**

- [Deadline propagation](/docs/pattern-library/deadline-propagation) — required: Every call to the service runs inside the remaining request deadline with a bounded read.
- [Resilience policy](/docs/pattern-library/resilience-policy) — required: The one seam ends every call in exactly one failure kind and retries only idempotent operations.
- [Latency tracing](/docs/pattern-library/latency-tracing) — optional when callers should see the service's share of a request in Server-Timing: The Server-Timing split is an enhancement for diagnosing the second hop; the seam works without it.

**Applies (principles to review the work against)**

- [Secure by Design](/docs/pattern-library/secure-by-design) — Records that add a connection, a secret, an endpoint or stored personal data answer its seven questions in order, and write down an answer that does not hold.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).

**Referenced by**

- [Crossing contract](/docs/pattern-library/crossing-contract)


---

_Machine-readable record: `external-service-runtime` in `pattern-library/registry.json`._
