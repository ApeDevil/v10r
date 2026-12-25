---
title: "Optimistic mutation"
description: "The confirmed value and the pending intents are stored separately and the UI reads the fold of one over the other, so a failed mutation rolls back exactly …"
category: "Interaction Velocity"
---

# Optimistic mutation

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Interaction Velocity · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · 2/5 invariants verified, 2 partial · **Risk:** low — client-side state; the server contract is unchanged

The confirmed value and the pending intents are stored separately and the UI reads the fold of one over the other, so a failed mutation rolls back exactly — even with later mutations applied on top — and a repeated intent executes once.

**When to use:** Use for reversible, predictable actions where failure is uncommon: rename, toggle, reorder, move, favourite. Never for payments, irreversible deletion, or permission changes.

**Capabilities:** optimistic UI · instant interaction · rollback · idempotency · perceived latency

[Explore its composition, dependencies, evidence and adoption plan](/ontology/optimistic-mutation)

## Avoid when

- The action is a payment, an irreversible deletion or a permission change — a rollback cannot restore it
- The client cannot predict the server-side outcome, so the optimistic value would be a guess
- Failure is common, so the rollback path runs about as often as the confirmed one

## Alternatives

- **Pessimistic submit: disable the control and wait for the server's answer** — prefer when the action is irreversible, touches authorization, or has an outcome the client cannot predict

## Docs

- [docs/blueprint/velocity/interaction.md#optimistic-mutation](/docs/blueprint/velocity/interaction) — The pattern, and what must never go through it ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/velocity/interaction.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/velocity/interaction.md))

## Code

- `src/lib/state/optimistic.svelte.ts` — OptimisticValue: base + pending intents, folded on read ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/optimistic.svelte.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/optimistic.svelte.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/state/optimistic.svelte.test.ts` (1 selected test group) — verifies (passed, current) · covers confirmed-stored-separately (partly), rollback-removes-intent, apply-is-pure (partly), same-key-executes-once · claims: A failed commit sets status error, exposes the error message and returns { ok: false }. pendingKeys and isPending report in-flight keys, and a key can run again after it settles. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/optimistic.svelte.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/optimistic.svelte.test.ts))
- unit-test `src/lib/state/optimistic.svelte.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: temporaryId values are recognised by isTemporaryId and server-style ids are not. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/optimistic.svelte.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/optimistic.svelte.test.ts))
- unit-test `src/lib/state/concurrent-writers.test.ts` (1 selected test group) — partially verifies (passed, current) · covers confirmed-stored-separately (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/concurrent-writers.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/concurrent-writers.test.ts))

## Proof

- [`/showcases/velocity/interaction`](/showcases/velocity/interaction)

## Invariants

- `confirmed-stored-separately` [partially verified] Optimistic UI never silently diverges permanently from canonical state — the confirmed value is stored separately and is only ever replaced by the server's answer.
- `rollback-removes-intent` [verified] Rollback is the removal of one intent from the pending list, never an undo applied in place; later intents stay applied because they are re-folded over the unchanged base.
- `apply-is-pure` [partially verified] `apply` is re-run on every read and must be pure.
- `same-key-executes-once` [verified] A mutation submitted again with the same key while the first is in flight executes once: the second caller joins the first. A retry after it settled runs again.
- `security-never-optimistic` [not verified] Security and authorization are never optimistic. The server stays the authority.

## Emulation notes

- Derive the mutation key from what the intent MEANS, target value included (`rename:file-7:notes.md`). Without the value a different second rename is dropped; with a timestamp every double-click is a distinct intent.
- The mutation key is not an idempotency header: that one must be unique per request, so send a UUID. Where two writes to one row can overlap, give both the same `target`: they are sent one at a time, so the server ends on the last click, and on → off → on keeps its third click.
- `mutate` resolves with an outcome object instead of throwing: a fire-and-forget caller that ignores the promise must not produce an unhandled rejection.
- `$effect` never runs under vitest's node environment — unit-test the state machine and prove the reactive wiring in a browser.
- A failed answer is not a failed save: after a timeout or a dropped connection the write may have landed, so re-read and `reconcile` instead of trusting the rollback.
- An answer or a read can predate a change confirmed after it was sent. Do not adopt it: accept the intent, mark the outcome stale and read again.

---

_Machine-readable record: `optimistic-mutation` in `pattern-library/registry.json`._
