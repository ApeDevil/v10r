# Consented remote run

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** pattern — build it in the target project

**Category:** Admin & Privacy · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 stale · 1 unverified-showcase) · 5/7 invariants verified, 2 partial · **Risk:** high: a missed question sends private documents away, which cannot be taken back

A person picks where a job on their documents runs. On the device it needs no account, network or allowance. On a service it is off until allowed, and every run asks first with recipient, documents, size and estimated use; exactly that is sent, once. Neither place ever stands in for the other, and an allowance that cannot be read admits nothing.

**When to use:** Use when the same job can run on the device or on a service, and what is sent is private or uses a limited allowance.

**Capabilities:** execution choice · per-run consent · disclosure before sending · allowance check before sending · cancellable local job

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/consented-remote-run)

**Needs:** conditional external-api (when the job is offered on a service at all; the local run needs none), relational-db (when the service counts use that has to outlast its process) · v10r's implementation uses web-worker

## Avoid when

- The job only exists on a server and people come for exactly that: one clear notice is enough
- Nothing private is sent and the work costs nothing

## Alternatives

- **One consent for a purpose, kept until it is taken back (consent-cookies)** — prefer when the same small, known data is handled again and again
- **Admission per caller class on the server (resource-entitlement)** — prefer when the question is who may spend, not whether a person's documents may leave

## Docs

- `docs/blueprint/desk/portable-workspace.md#resources` — What to take, what to tell people, and how allowances are configured ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/desk/portable-workspace.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/desk/portable-workspace.md))

## Code

- `src/lib/workspace/execution-policy.ts` — decideExecution: it is not told where documents are kept ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/execution-policy.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/execution-policy.ts))
- `src/lib/workspace/remote-run.ts` — The only way to a service: check, ask, check again, send once ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/remote-run.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/remote-run.ts))
- `src/lib/workspace/execution-preference.ts` — never, unless the person allowed asking ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/execution-preference.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/execution-preference.ts))
- `src/lib/workspace/resource-policy.ts` — Whether a use fits; unknown is not free ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/resource-policy.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/resource-policy.ts))
- `src/lib/workspace/resource-account.ts` — Setting an estimate aside, then counting the use once per request ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/resource-account.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/resource-account.ts))
- `src/lib/workspace/index-project.ts` — A local job with limits, progress and cancelling ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/index-project.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/index-project.ts))
- `src/lib/workspace/document-indexer.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/document-indexer.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/document-indexer.ts))
- `src/lib/workspace/document-indexer.worker.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/document-indexer.worker.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/document-indexer.worker.ts))
- `src/lib/workspace/document-index.ts` — Accepts a service's answer only for the documents that were sent ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/document-index.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/document-index.ts))
- `src/lib/workspace/until-aborted.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/until-aborted.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/until-aborted.ts))
- `src/lib/workspace/simulated-remote.ts` — A service played in memory ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/simulated-remote.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/simulated-remote.ts))
- `src/lib/workspace/example-service.ts` — Every invented figure in one place ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/example-service.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/example-service.ts))
- `src/lib/utils/canonical-json.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/utils/canonical-json.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/utils/canonical-json.ts))
- `src/lib/components/workspace/WordSearch.svelte` — The choice, the question and the answer, shown on /showcases/allowances ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/workspace/WordSearch.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/workspace/WordSearch.svelte))
- `tests/workspace-consumer/field-notes.ts` — countWords and countWordsRemotely, in a program without the Desk ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/workspace-consumer/field-notes.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/workspace-consumer/field-notes.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/workspace/execution-policy.test.ts` (2 selected test groups) — verifies (passed, current) · covers no-fallback-between-places (partly), consent-covers-one-disclosure ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/execution-policy.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/execution-policy.test.ts))
- unit-test `src/lib/workspace/execution-preference.test.ts` — verifies (passed, current) · covers remote-off-by-default ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/execution-preference.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/execution-preference.test.ts))
- unit-test `src/lib/workspace/remote-run.test.ts` (3 selected test groups) — verifies (passed, current) · covers sent-as-disclosed, unknown-admits-nothing, consent-covers-one-disclosure (partly) · claims: A cancelled or failed run says whether the documents had left the device. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/remote-run.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/remote-run.test.ts))
- unit-test `src/lib/workspace/resource-account.test.ts` (3 selected test groups) — verifies (passed, current) · covers counted-once, unknown-admits-nothing (partly), examples-marked (partly) · claims: Two simultaneous runs that only fit one at a time are not both admitted, within one process. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/resource-account.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/resource-account.test.ts))
- unit-test `src/lib/workspace/example-service.test.ts` — partially verifies (passed, current) · covers examples-marked (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/example-service.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/example-service.test.ts))
- unit-test `src/lib/workspace/resource-policy.test.ts` — partially verifies (passed, current) · covers unknown-admits-nothing (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/resource-policy.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/resource-policy.test.ts))
- unit-test `src/lib/workspace/index-project.test.ts` (2 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: The local job makes no request, stays within its limits, names what it left out and stops at once when cancelled. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/index-project.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/index-project.test.ts))
- unit-test `src/lib/workspace/independent-consumer.test.ts` (1 selected test group) — partially verifies (passed, current) · covers consent-covers-one-disclosure (partly), sent-as-disclosed (partly), unknown-admits-nothing (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/independent-consumer.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/independent-consumer.test.ts))
- browser-test `tests/browser/allowances.spec.ts` — stale · covers remote-off-by-default (partly), consent-covers-one-disclosure (partly), examples-marked (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/allowances.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/allowances.spec.ts))

## Proof

- [`/showcases/allowances`](https://www.v10r.dev/showcases/allowances) — Search a sample project here or on the example service, and see what a use takes from the allowance

## Invariants

- `no-fallback-between-places` [partially verified] A job runs where the person chose or not at all. A local failure never starts a remote run, and a remote failure never starts a local one.
- `remote-off-by-default` [verified] No service is used until the person allows it, and any unknown stored choice counts as not allowed.
- `consent-covers-one-disclosure` [verified] Every run asks. Consent covers one recipient, set of documents, size and estimate; any change asks again.
- `sent-as-disclosed` [verified] What is sent is the bytes that were measured for the question, once, without names, paths or project. There is no retry by itself.
- `unknown-admits-nothing` [verified] An allowance that is missing, unreadable or used up refuses before the person is asked and before anything is sent.
- `counted-once` [verified] An estimate is set aside before a run and settled after it, once per request however often it arrives, and never above what was agreed.
- `examples-marked` [partially verified] Every example figure is marked as one and shown so, never as a price or a measurement.

## Emulation notes

- Do not hand the decision where documents are kept: a workspace on a service does not mean that work may run there.
- Check policy, connection and allowance before the question and again after it, because it may stay open for minutes.
- Keep the measured byte sequence and send that one. Building the request after the question can include a later edit.
- Say whether documents had left when a run is cancelled or fails; the use may already count.
- Treat the answer as untrusted input.
- The service has to check consent size, allowance and request identity itself. This side only keeps an honest page honest.
- No real service or paid provider was tried. Replace every example figure, and keep the mark until you have.

## Relationships

**References (context only, never a step)**

- [Portable workspace](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/portable-workspace.md) — Where the documents live, chosen apart from where work runs.
- [Resource Entitlement](resource-entitlement.md) — What the service decides about the caller once a run arrives.
- [AI daily token budget](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/ai-token-budget.md) — A daily cap for one kind of metered run.

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/design-philosophy.md) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.
- [Secure by Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/secure-by-design.md) — Records that add a connection, a secret, an endpoint or stored personal data answer its seven questions in order, and write down an answer that does not hold.

**Assumes (platform conventions in scope)**

- [Component-first UI system](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/component-system.md) — UI records are built from the layered component system (component-first).

**Referenced by**

- [Voice input](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/voice-input.md)
- [Portable workspace](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/portable-workspace.md)


---

_Machine-readable record: `consented-remote-run` in `pattern-library/registry.json`._
