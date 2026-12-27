---
title: "Form draft recovery"
description: "Brings back what you typed when a page closes too early."
category: "Forms & Validation"
---

# Form draft recovery

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Forms & Validation · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · 2/6 invariants verified, 4 partial · **Risk:** low — a failed write degrades to the old behaviour (a leave prompt), and a bad draft is discarded by type checks

What a person types into a form is kept in localStorage per account and form, stripped of credential-like fields, offered back after a closed tab or crash (never applied on its own), cleared on a valid submit; the leave prompt fires only when the draft could not be kept.

**When to use:** Use when a form takes long enough to fill that losing it to a closed tab, crash or expired session would hurt.

**Capabilities:** form drafts · draft recovery · unsaved changes guard · leave prompt · localStorage persistence

[Explore its composition, dependencies, evidence and adoption plan](/ontology/form-draft-recovery)

## Avoid when

- The form holds secrets or regulated data a shared browser must never retain, beyond what field exclusion covers
- The work must survive sign-out or move between devices — keep a server-side draft instead

## Alternatives

- **Server-side drafts with a save queue (versioned-document-session)** — prefer when the draft must survive sign-out, sync across devices or be shared
- **SvelteKit snapshots (export const snapshot)** — prefer when restoring on back/forward within one session is enough
- **Superforms taintedMessage alone** — prefer when the form is short and a leave prompt is all the protection it needs

## Docs

- [docs/blueprint/forms.md#draft-recovery](/docs/blueprint/forms) — The store, the binding, the offer, and why the guard fires only on a refused write ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/forms.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/forms.md))

## Code

- `src/lib/state/form-draft.ts` — createFormDraftStore: keying, sanitising, credential filter, injected storage ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/form-draft.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/form-draft.ts))
- `src/lib/state/form-draft.svelte.ts` — createFormDraft: the Superforms binding; pass `submission` to use:enhance ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/form-draft.svelte.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/form-draft.svelte.ts))
- `src/lib/state/leave-guard.svelte.ts` — guardUnsavedChanges / leaveDecision: one beforeNavigate, native prompt on leave ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/leave-guard.svelte.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/leave-guard.svelte.ts))
- `src/lib/components/composites/draft-recovery-notice/DraftRecoveryNotice.svelte` — Restore or discard ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/composites/draft-recovery-notice/DraftRecoveryNotice.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/composites/draft-recovery-notice/DraftRecoveryNotice.svelte))
- `src/lib/state/form-draft-recovery.ts` — The rules of offer, restore and submit, without Svelte ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/form-draft-recovery.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/form-draft-recovery.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/state/form-draft.test.ts` (1 selected test group) — verifies (passed, current) · covers offered-never-applied (partly), no-credentials-stored (partly), per-account-keys (partly) · claims: The draft store round-trips typed data with a savedAt, clears, drops drafts of another form version, unknown fields, wrongly typed values and unparseable JSON on read, and reports a refused write while surviving missing or throwing storage. isSensitiveField flags credential-like names in camelCase, snake_case and kebab-case without flagging plain names. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/form-draft.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/form-draft.test.ts))
- unit-test `src/lib/state/leave-guard.test.ts` (1 selected test group) — partially verifies (passed, current) · covers leave-prompt-lossy-only (partly) · claims: leaveDecision allows without asking when nothing would be lost, cancels a document unload without its own confirm, and follows the confirm answer for in-app navigations. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/leave-guard.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/leave-guard.test.ts))
- unit-test `src/lib/state/interrupted-work.test.ts` (1 selected test group) — verifies (passed, current) · covers newer-value-kept ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/interrupted-work.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/interrupted-work.test.ts))
- browser-test `tests/browser/interrupted-work.spec.ts` — partially verifies (passed, current) · covers newer-value-kept (partly), kept-means-held (partly) · claims: A crash while typing, a refused submit and a second tab lose nothing typed. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/interrupted-work.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/interrupted-work.spec.ts))
- unit-test `src/lib/state/form-draft-recovery.test.ts` (1 selected test group) — verifies (passed, current) · covers per-account-keys (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/form-draft-recovery.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/form-draft-recovery.test.ts))
- unit-test `src/lib/state/form-draft-recovery.test.ts` (1 selected test group) — partially verifies (passed, current) · covers kept-means-held (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/form-draft-recovery.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/form-draft-recovery.test.ts))

## Proof

- [`/showcases/forms/advanced/draft`](/showcases/forms/advanced/draft) — Type, reload, restore; the password never comes back

## Invariants

- `offered-never-applied` [partially verified] A draft is offered, never applied on its own, and never offered when it equals the form.
- `no-credentials-stored` [partially verified] No credential-like field and no field outside the form's shape is ever written to storage.
- `per-account-keys` [verified] Drafts are keyed per account and form; another account in the same browser sees none. When a page learns that its account changed, the earlier account's drafts leave the page.
- `leave-prompt-lossy-only` [partially verified] The leave prompt fires only for work that could not be kept.
- `newer-value-kept` [verified] Restoring a draft never replaces a newer value on its own: the person sees both and chooses.
- `kept-means-held` [partially verified] A draft counts as kept only while the browser holds it; text the browser refused is offered from memory, and leaving asks.

## Emulation notes

- Validate a stored draft against the form's own initial data, not a schema of its own — a form change then drops stale fields without a migration.
- Touch storage only after mount; reading it during initialisation makes the server and client renders disagree.
- Let the router own the unload prompt (cancel on type 'leave') instead of adding a beforeunload listener per form.
- Store only the fields that differ from the loaded data, compared with a snapshot (Superforms mutates its store in place), so a restore leaves untouched fields at their newer server value.
- Give every page load its own slot and store on every change, without a pause. Form libraries write the server's answer over the form: keep what was typed since
- Put the record into the form id when one form edits many (`product:42`), or one record's draft is offered on another. Everyone signed out in one browser shares the `anon` draft: give a public form that asks for personal data no draft.
- Sign-out must erase the drafts (here `Clear-Site-Data: "storage"`); without it the text stays readable on a shared computer. Drafts here do not expire.
- Read the owner again on every change, not once at page load, and read a stored draft back before saying it is kept. Until a tab hears of a sign-out elsewhere, typing still goes to the earlier account.

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Schema-validated forms](/docs/pattern-library/schema-validated-forms) — Drafts are kept per form and stripped to the form’s schema shape.

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first).


---

_Machine-readable record: `form-draft-recovery` in `pattern-library/registry.json`._
