# Forms Architecture

Type-safe forms with real-time validation using Superforms and Valibot.

> Schema definition, `superValidate`, `superForm`, the Valibot API, and the Valibot-vs-Zod rationale live in the **`valibot-superforms`** skill. This doc covers only v10r's decisions: the hybrid Better-Auth-vs-Superforms split, file locations, project gotchas, and the accessibility patterns this project mandates.

---

## Strategy

**Hybrid Approach:** Superforms + Valibot for most forms, Better Auth client for authentication.

| Component | Choice | Why |
|-----------|--------|-----|
| Form library | Superforms 3 | SvelteKit-native, progressive enhancement |
| Validation | Valibot | Smaller than Zod, tree-shakeable, fast |
| Enhancement | `use:enhance` | No full-page reloads |
| Feedback | Inline + Toast | Context-dependent error display |

### Hybrid Approach: When to Use What

| Form Type | Use | Why |
|-----------|-----|-----|
| Email entry (login) | **Better Auth client** | Built-in rate limiting, magic link + OTP |
| OTP verification | **Better Auth client** | Token validation, expiry handling |
| OAuth flows | **Better Auth client** | Redirect handling built-in |
| Profile updates | **Superforms + Valibot** | Not auth-critical, benefits from real-time validation |
| Settings / preferences | **Superforms + Valibot** | Standard CRUD, good UX with debounced validation |
| Contact / feedback forms | **Superforms + Valibot** | Server actions, email integration |
| CRUD operations | **Superforms + Valibot** | Data mutations with optimistic UI |

**Rationale:** Better Auth's client methods (`signIn.magicLink`, `signIn.otp`) handle security concerns that Superforms would need to replicate. Using Superforms for auth would mean re-implementing rate limiting, manual CSRF handling, and potential security gaps.

See [auth.md](./auth.md#authentication-flows) for Better Auth form implementations.

### Three responsibilities, one approach each

| Responsibility | Approach | Failure |
|----------------|----------|---------|
| **Simple native** — convenience in the browser | Constraint validation (`required`, `type`, `maxlength`) | Shown by the browser; **never trusted** by the server |
| **Structured validated** — anything a person types | Superforms + Valibot (`superValidate`) | Field errors returned with the form |
| **Server-authoritative command** — a form that names its target (delete this row, approve that request, revoke one session) | `commandFields` / `readCommandFields` (`#lib/server/http/command-form.ts`) | `fail(400, …)` in the adapter, in the action's existing failure shape |

A command target is never cast: `formData.get('id') as string` passes a missing field on as
`null`, and `String(fd.get('id') ?? '')` hides it behind an empty string the action may not
check. `commandFields` requires each target present, a non-blank string, at most 200 characters
and free of control characters; it is framework-free, so the adapter decides the response.
A free-text field outside those two reads as `typeof v === 'string' ? v : ''`.

`src/lib/server/http/command-form.gate.test.ts` enforces the third: a textual scan of every
`+page.server.ts` and `+server.ts` under `src/routes/` fails on either cast shape, with no
exception list.

---

## Schema Location Strategy

Schema definition is skill territory; **where** schemas live in v10r is not:

| Schema Type | Location | Example |
|-------------|----------|---------|
| Route-specific | Top of `+page.server.ts` | Login form |
| Shared/reused | `#lib/schemas/*.ts` | User profile |
| Complex nested | `#lib/schemas/*.ts` | Address, wizard steps |

Export `v.InferInput<typeof schema>` types alongside each schema for reuse.

### One verdict on both sides

The browser and the server run the same schema, but not on the same text: a posted line break
arrives as CRLF, so a message at its limit passed in the browser and failed on the server. Text
fields therefore take their rules from `#lib/schemas/text-rules.ts`: `unixLineBreaks()` first in a
multi-line pipe, a `maxLength`, and `singleLine()` or `textBlock()`, because PostgreSQL `text`
refuses U+0000 and the write would end as a 500. Every check carries its own message: Valibot's
default repeats the received value. `input-boundary.test.ts` walks every schema in `#lib/schemas/`
and fails on a text field without a bound, a control-character rule or a message.

---

## Server + Client Wiring

The standard loop: `superValidate(valibot(schema))` in `load`, `superValidate(request, valibot(schema))` in the action (return `fail(400, { form })` when invalid), and `superForm(data.form, { validators: valibotClient(schema) })` on the client. The skill covers the generic shape — below are the v10r conventions layered on top.

### Validation Timing

**Default: `'auto'` (recommended)** — the research-backed "reward early, validate late" pattern. Validates on **blur** for pristine fields, and on **input** only after errors appear. Don't specify `validationMethod` unless you need to override it.

| Question | Answer | Use |
|----------|--------|-----|
| Need real-time feedback? (password strength, live char count) | Yes | `'oninput'` |
| Does validation require a server call? (username availability) | Yes | `'oninput'` + `delayMs: 500` |
| Is the form complex with expensive validation? | Yes | `'onblur'` |
| Standard form fields? | Yes | `'auto'` (default) |

### Debounce Timing Guidelines

Research shows **100-300ms** feels instant; **>300ms** feels sluggish.

| Validation Type | Recommended Delay | Rationale |
|-----------------|-------------------|-----------|
| Client-side only | **150ms** | Fast feedback, no API cost |
| Mixed client/server | **300ms** | Balance responsiveness and efficiency |
| Async server checks | **500ms** | Reduce API calls, wait for typing pause |

---

## Error Display Patterns

Three surfaces: inline field errors, a form-level `$message`, and toast notifications.

### When to Use Each

| Context | Error Display |
|---------|---------------|
| Field validation | Inline under field |
| Auth errors (invalid code, expired link) | Form-level message |
| Server errors (500) | Toast notification |
| Success feedback | Toast notification |
| Multi-step wizard | Summary at step top |

### Error Priority Hierarchy

When multiple error types occur simultaneously, follow this priority to avoid overwhelming users:

| Priority | Error Type | Display Method | Suppress Others? |
|----------|------------|----------------|------------------|
| 1 (Highest) | Network failure | Toast (error) | Yes — hide form errors |
| 2 | Server error (500) | Form-level message | Yes — skip field errors |
| 3 | Rate limit exceeded | Form-level message | Yes — skip field errors |
| 4 | Auth failure | Form-level message | No |
| 5 | Multiple field errors | Inline + focus first | No toast |
| 6 (Lowest) | Single field error | Inline only | No |

**Implementation** — a network failure goes to a toast in `onError`; everything the action returns is already in `$errors` and `$message`. Superforms moves the focus to the first invalid field by itself (`autoFocusOnError`, matched by `aria-invalid="true"`); add no handler for it: `onResult` runs before the errors render.

```typescript
onError({ result }) {
  if (result.error?.message?.includes('fetch')) toast.error('Connection lost. Please check your network.');
}
```

---

## Data Invalidation After Form Actions

Form actions using `use:enhance` call `refreshAll()` after a successful submission, re-running all load functions on the current page (`page.state` survives). SvelteKit's own `enhance` callback opts out with `update({ refreshAll: false })`; Superforms 3 keeps its option name, `invalidateAll`. Outside a form, call `refreshAll()` from `$app/navigation`; it replaces Kit's `invalidateAll()`.

| Pattern | Use Case | Example |
|---------|----------|---------|
| Superforms `invalidateAll: true` (default) | User login/logout | Update global user state |
| `invalidate('/api/items')` | Item CRUD on list page | Refresh items list only |
| Superforms `invalidateAll: false` + local state | Real-time preview | Update component state without refetch |
| `goto()` + automatic invalidation | Create → Detail page | Navigate + fresh data |
| Redirect from server | Create → List page | `redirect(303, '/items')` |

### Optimistic Updates Pattern

Set `invalidateAll: false`, mutate local `$state` in `onSubmit`, reconcile with the server item in `onResult`, and roll back in `onError`:

```typescript
let items = $state(data.items);

const { form, enhance } = superForm(data.form, {
  invalidateAll: false,

  onSubmit() {
    const tempId = `temp_${Date.now()}`;
    items = [...items, { id: tempId, ...formData }];
  },
  onResult({ result }) {
    if (result.type === 'success' && result.data?.item) {
      items = items.map(i => i.id.startsWith('temp_') ? result.data.item : i);
    }
  },
  onError() {
    items = items.filter(i => !i.id.startsWith('temp_'));
    toast.error('Failed to create item');
  },
});
```

**Prefer a server-side `redirect(303, ...)`** when navigating after a mutation (automatic invalidation). Use client-side `invalidate()` when staying on the page.

---

## Form Patterns

### Edit Form (Loading Existing Data)

Pass existing data as the **first** parameter to `superValidate()` to pre-populate the form:

```typescript
// load
const form = await superValidate(existingUser, valibot(userSchema));
```

Superforms resets a form after success **by default**, to the values the page was loaded with: an edit form that keeps the default shows the old values right after saving the new ones. Set `resetForm: false`, and gate the save button on `isTainted($tainted)` — `$tainted` alone stays truthy after a change is undone:

```typescript
const { form, tainted, isTainted } = superForm(data.form, {
  validators: valibotClient(userSchema),
  resetForm: false,
});
```

```svelte
<Button type="submit" disabled={!isTainted($tainted)}>Save</Button>
```

### Reset After Submit

The default (`resetForm: true`) clears the form after a successful response: right for feedback forms, surveys, or anything the user might submit again. A success message set via `message()` persists through the reset.

### Multi-Step Wizard

Compose per-step schemas and merge them for the submit. The browser's step checks are a courtesy: the action validates `wizardSchema` as a whole, because a post can skip every step.

```typescript
export const wizardSchema = v.object({
  ...step1Schema.entries,
  ...step2Schema.entries,
  ...step3Schema.entries,
});
```

`validateForm({ update: true })` writes errors for **every** field, so a naive wizard greets step 2 with "required" on fields nobody has seen. Show only the current step's errors, derive its fields from its schema, move the focus to the first error or the new step's first control, and send a server error back to the step that owns the field. Worked example: `/showcases/forms/patterns/wizard`.

### Dependent Fields (Cascade)

Derive child options from the parent value and reset children when the parent changes. The action checks that the child belongs to the parent: a schema of three strings accepts any combination.

```svelte
<script>
  let states = $derived($form.country ? data.statesByCountry[$form.country] ?? [] : []);

  $effect(() => {
    if ($form.country) { $form.state = ''; $form.city = ''; }
  });
</script>
```

### Confirmation Modal

Cancel auto-submit in `onSubmit`, show the dialog, then call `submit()` programmatically on confirm:

```typescript
const { enhance, submit } = superForm(data.form, {
  onSubmit({ cancel }) {
    cancel();
    showConfirm = true;
  },
});
```

Use the project [`ConfirmDialog`](./design/components.md) composite — not a raw modal.

### Server-Only Validation Errors

For conditions only the server can check — a duplicate email, an expired invite code — use `setError()` for a per-field error and `message()` for a form-level one, both from the action:

```typescript
import { message, setError, superValidate } from 'sveltekit-superforms';

if (await emailTaken(form.data.email)) {
  return setError(form, 'email', 'This email is already registered.');
}
if (codeExpired) {
  return message(form, 'This invite code has expired.', { status: 400 });
}
```

These run alongside — not instead of — the synchronous Valibot schema: the schema catches shape errors before submit; `setError`/`message` catch what needs a database lookup.

### File Upload

The real file-upload form in v10r is the **image-metadata showcase**: schema in `#lib/schemas/showcase/image-metadata.ts`, server resolver in `#lib/server/imagemeta/`. The upload is processed server-side with Sharp and stored in [R2](../stack/data/r2.md).

It validates the **metadata** about the image (title, alt text, keywords, category, optional GPS) through Superforms + Valibot — not the file bytes. The codebase does **not** use Valibot file validators (`v.file`, `v.mimeType`, `v.maxSize`) or `withFiles()` anywhere; file constraints are enforced in the server resolver.

> If you do need schema-level file validation in a new form, Valibot v1 offers `v.file` / `v.mimeType` / `v.maxSize`, and Superforms offers `withFiles()` on `fail`. Neither is currently used in this repo. A form that posts files needs `enctype="multipart/form-data"`; client-side preview via `URL.createObjectURL(file)`.

### Array / Dynamic Fields — v10r Gotcha

> **Progressive Enhancement Warning:** `dataType: 'json'` **breaks** the no-JS path. The form will NOT work without JavaScript, `use:enhance` is mandatory, and `disabled` is ignored (all `$form` data posts regardless). Only use it for nested objects/arrays where a no-JS fallback isn't required.

A top-level array of primitives works in the default `dataType: 'form'` mode **only if each element is backed by a real DOM input named after the field** — Superforms reads it server-side via `formData.getAll('fieldName')`.

A `bind:value`-only component that renders no named inputs (a tag-chips / `TagInput`-style component) silently posts an **empty array**: the server receives `[]` and the data is lost. Two fixes:

- **Mirror each element in a hidden named input** (progressive-enhancement-friendly — array still posts with JS off):

  ```svelte
  <TagInput bind:value={$form.keywords} />
  {#each $form.keywords as keyword}
    <input type="hidden" name="keywords" value={keyword} />
  {/each}
  ```

- **Switch to `dataType: 'json'`** — but this breaks the no-JS path (see the warning above).

### Async Validation (Server-Side Checks)

For username availability / email uniqueness, v10r **does not** use a Valibot async schema. The Superforms schema stays synchronous; the availability check is a separate debounced `fetch` to a dedicated, rate-limited API endpoint, decoupled from Superforms/Valibot validation.

The `/showcases/forms/validation/async` example wires it this way:

1. The form validates against a plain sync `v.object` (`asyncSchema` in `#lib/schemas/showcase/validation.ts`) via `superValidate(request, valibot(asyncSchema))`.
2. An `oninput` handler debounces (~400ms), then `fetch`es `/api/showcases/check-username?u=…`, which returns `{ available }`.
3. The endpoint (`src/routes/api/showcases/check-username/+server.ts`) is a rate-limited `GET`. Its answer is a hint: it can be stale, refused (429) or skipped, so the action asks the same function again and answers with `setError`.

```typescript
// client — debounced check, independent of Superforms
debounceTimer = setTimeout(async () => {
  const res = await fetch(`/api/showcases/check-username?u=${encodeURIComponent(username)}`);
  if ($form.username !== username) return;
  usernameAvailable = res.ok ? (await res.json()).data.available : null;
}, 400);
```

> Valibot does ship async schemas (`v.objectAsync` + `v.pipeAsync` + `v.checkAsync`) for inline server checks, but **v10r does not use them** — the dedicated-endpoint pattern above is the project convention.

---

## Draft recovery

**Problem.** A long form is lost to a closed tab, a crash, a dead battery or an expired session,
and the usual defence — a "Leave site?" prompt on every dirty form — guards none of those and
trains people to click through it. The opposite mistake is just as common: a draft restored on
its own, so a stale value is submitted without anyone noticing, or a draft written to a shared
browser where the next account reads it.

**Method.** Keep what was typed, offer it back, guard only what could not be kept.

| Piece | Where | Rule |
|---|---|---|
| Draft store | `src/lib/state/form-draft.ts` | One `localStorage` slot per page load, `v10r:form-draft:<userId or anon>:<formId>:<page load>`, on the slots of `document-drafts.ts`, so two tabs never overwrite each other. A write keeps only the fields that differ from the loaded data, each with the value it replaced, and drops credential-like names (password, token, card, …) and `exclude`d fields. A read keeps only the form's own fields with the form's types. Storage is injected and every failure is "no draft" |
| Recovery | `src/lib/state/form-draft-recovery.ts` | Follows the Superforms data: every change is stored in the same task, with no debounce to lose on a crash. Framework-free, so every order of events is tested |
| Superforms binding | `src/lib/state/form-draft.svelte.ts` | `createFormDraft(sf, { formId, owner: () => userId })` and `use:enhance={draft.submission}`. A stored draft that differs from the form becomes an **offer**. Storage is touched only in `$effect`, so SSR and hydration agree |
| Offer UI | `DraftRecoveryNotice` (composite) | Restore or discard. A field with a newer value is listed with the drafted text and changes only through **Replace them with my draft** |
| Leave guard | `src/lib/state/leave-guard.svelte.ts` | `guardUnsavedChanges(isDirty, message)`: one `beforeNavigate` — a `confirm` for in-app navigation, `cancel()` for `type === 'leave'` so the browser shows its own unload prompt. No own `beforeunload` listener |

**What Superforms does to typed text.** It writes every answer of the server over the form, and new
page data too, and calls the result clean. So `isTainted()` is false after a refused submit, and
text typed while the request ran is gone. `form-draft-recovery.ts` puts that text back, keeps the draft of a
refused submit, and offers input that a page refresh replaced.

**Guard only what is lost.** A form whose draft was written loses nothing on leave, so its guard
predicate is `draft.saveFailed` — the prompt appears only when the browser refused
the write (quota, private mode), no longer holds it (another tab signed out) or a changed field holds what a draft cannot carry (a nested object). Text it refused stays in memory, and is offered when a refresh replaces it. A component with no draft (the palette workshop) guards plain
`dirty`.

**Sign-out erases drafts on purpose.** Sign-out sends `Clear-Site-Data: "storage"`; a draft is a
convenience for the person at this browser, not a record, and it must not outlive their session
on a shared machine. Work that has to survive sign-out is a server-side draft
(`versioned-document-session`), not this.

**The account can change under an open page.** A refresh after a sign-in or sign-out in another tab brings
the next account's data to the same component. So `owner` is a function: the page drops the earlier
account's offer and stores later typing for the new one. Text typed signed out is not carried into an account.

**Limits.** An action that redirects sends no form back, so call `draft.clear()` in `onResult` once
the redirect means success, not a trip to the sign-in page. The same goes for a reset button:
without it the emptied text is offered back. When a submit was accepted but its answer never
arrived, an edit form drops the draft on the next load because the data already matches; a create
form offers it again, so guard the action with an idempotency key. Everyone signed out in one
browser shares the `anon` drafts, so pass no draft to a public form that asks for personal data. A
form that edits many records names the record in `formId` (`product:42`) and sits in a `{#key}` for
it, because the binding keeps the record it started with. Drafts do not expire.

**Invariants.**
- A draft is offered, never applied on its own, and never offered when it equals the form.
- Restoring never replaces a newer value; the person sees both and chooses.
- No credential-like field and no field outside the form's shape is ever written.
- Drafts are keyed per account; another account in the same browser sees none.
- A draft counts as kept only while the browser holds it; text it refused is offered from memory, and leaving asks.
- An accepted submit clears the draft of the page that sent it; a refused one does not.

Live: `/showcases/forms/advanced/draft`.

## Mobile UX

### Input Types and inputmode

Use the right combination of `type`, `inputmode`, and `autocomplete`:

| Field Type | type | inputmode | autocomplete |
|------------|------|-----------|--------------|
| Email | `email` | `email` | `email` |
| Phone | `tel` | `tel` | `tel` |
| Numeric code | `text` | `numeric` | `one-time-code` |
| Decimal price | `text` | `decimal` | — |
| URL | `url` | `url` | `url` |
| Search | `search` | `search` | — |

2FA code field: `type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxlength="6"`.

### Touch Targets

| Standard | Level | Minimum Size |
|----------|-------|--------------|
| WCAG 2.2 | AA (required) | 24×24 CSS px |
| WCAG 2.1 | AAA (recommended) | 44×44 CSS px |

### iOS Safari Zoom Prevention

iOS Safari zooms in on inputs with `font-size < 16px`. Use the accessible fix:

```css
input, select, textarea {
  font-size: max(16px, 1rem);
}
```

**Never use** `maximum-scale=1` in the viewport meta tag — it breaks accessibility by preventing all user zooming.

---

## Accessibility

These patterns are **mandated** for v10r forms.

| Requirement | Implementation |
|-------------|----------------|
| **Labels** | Every input has an associated `<label>` |
| **Error announcements** | `role="alert"` on error messages |
| **Invalid state** | `aria-invalid="true"` on invalid inputs |
| **Error description** | `aria-describedby` linking to the error |
| **Focus management** | First error on submit failure (Superforms does it); new step in a wizard |
| **Loading state** | `aria-busy="true"` during submission |

### aria-live for Real-Time Validation

Pre-register live regions in the DOM on page load (empty containers work) so screen readers announce errors as they appear:

```svelte
<div aria-live="polite" aria-atomic="true">
  {#if $errors.email}
    <span id="email-error">{$errors.email}</span>
  {/if}
</div>

<input
  id="email"
  type="email"
  bind:value={$form.email}
  aria-invalid={$errors.email ? 'true' : undefined}
  aria-describedby={$errors.email ? 'email-error' : undefined}
/>
```

| Attribute | Use Case |
|-----------|----------|
| `aria-live="polite"` | Form validation errors (waits for pause) |
| `aria-live="assertive"` | Critical security alerts (interrupts) |
| `role="alert"` | Form-level errors (equivalent to assertive + atomic) |

**iOS VoiceOver:** add `aria-atomic="true"` for repeated announcements.

### Positive Feedback (Success States)

Show a checkmark on valid fields to reassure users:

```svelte
{#if $form.email && !$errors.email}
  <span class="success-icon" aria-label="Valid">✓</span>
{/if}
```

### Labels Inside `FormField`

`FormField` wires its label, description and error to a plain input through the ids its snippet passes. `Select`, `Switch`, `Checkbox` and `ToggleGroup` render a button or a group, so they read the same ids from the field's context (`form-field-context.ts`): a select is named by its label **and** its current value. Outside a `FormField`, pass `aria-label`.

---

## Constraints

### Prerendering

**Pages with form actions cannot be prerendered** — form actions need a server to handle POST.

```typescript
// ❌ Errors at build time
export const prerender = true;
export const actions: Actions = { default: async () => { /* ... */ } };
```

**Workaround:** use a `+server.ts` API route (can coexist with a prerendered page) and `superValidate(request, ...)` inside the `POST` handler.

---

## File Structure

Schemas live nested by domain under `#lib/schemas/` — no barrel `index.ts`:

```
src/lib/schemas/
├── style.ts                  # Top-level shared schema
├── app/                      # Settings, branding, notification preferences
├── admin/                    # Admin flags, model usage
├── blog/                     # Comments
├── dbops/                    # DB-ops operations
└── showcase/                 # Per-showcase form schemas
    ├── validation.ts         # realtime / async / server-check demos
    ├── image-metadata.ts     # File-upload metadata (see File Upload)
    └── …
```

Route-specific schemas stay at the top of their `+page.server.ts`.

---

## Summary

| What | How |
|------|-----|
| Form library | Superforms 3 |
| Validation | Valibot schemas (sync + async) |
| Auth forms | Better Auth client, NOT Superforms |
| Timing | Default `'auto'` (reward early, validate late) + context-aware debounce |
| Errors | Inline + form message + toast (with priority hierarchy) |
| Enhancement | `use:enhance` for no-reload |
| Mobile | Touch targets, inputmode, iOS zoom prevention |
| Files | Image-metadata showcase + Sharp + [R2](../stack/data/r2.md) (no `withFiles()`/`v.file`) |

---

## Related

- [design/components.md](./design/components.md) - Form field components (Input, Select, FormField)
- [design/tokens.md](./design/tokens.md) - Design tokens for form styling
- [auth.md](./auth.md) - Login/register form implementations
- [error-handling.md](./error-handling.md) - Error display patterns
- [pages.md](./pages.md) - `/showcases/forms` route

---

## Sources

- [Superforms Documentation](https://superforms.rocks/)
- [Valibot Documentation](https://valibot.dev/)
- [SvelteKit Form Actions](https://svelte.dev/docs/kit/form-actions)
- [WCAG 2.2 Target Size Minimum (AA)](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum)
- [ARIA Live Regions (MDN)](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Guides/Live_regions)
- [Inline Validation UX (Smashing Magazine)](https://www.smashingmagazine.com/2022/09/inline-validation-web-forms-ux/)
