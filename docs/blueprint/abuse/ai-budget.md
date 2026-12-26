---
description: "Daily token caps per account and for the whole site keep AI use from running up a cost."
---

# AI Daily Token Budget

Daily token caps that prevent cost amplification: one per account, so a single user cannot
exhaust the AI quota for everyone else, and one for the whole site, so many accounts together
cannot either. Every metered model call (generation, embedding, image input) is charged to one
of them before it runs, or is listed with the reason it is not
(`src/lib/server/ai/metered-calls.gate.test.ts`).

---

## Config

`DAILY_TOKEN_CAP` in [`src/lib/server/ai/config.ts`](../../../src/lib/server/ai/config.ts)
caps input + output tokens combined, per user, per UTC day. The number is not repeated here
— at the value it currently holds, spend lands around $1–2 per user per day on premium
models, and a doc that restates it is a doc that goes stale the first time it is tuned.

`SITE_DAILY_TOKEN_CAP` (same file) caps every charge together: all accounts plus the one
budget anonymous showcase runs share (`ANONYMOUS_BUDGET_ID`). Embedding tokens count against
both; they are metered by the provider like any other input.

---

## Redis Key Shape

```
ai:budget:{budgetId}:{YYYY-MM-DD}      one account, or `anonymous`
ai:budget-site:{YYYY-MM-DD}            every charge together
```

TTL: **25 hours** (`TTL_SECONDS = 25 * 60 * 60`). The extra hour past midnight ensures the key is still readable in the final minutes of a UTC day regardless of clock skew between app instances.

The `{YYYY-MM-DD}` segment is derived from `new Date().toISOString().slice(0, 10)` — always UTC.

---

## API (`#lib/server/ai/budget.ts`)

### `reserveTokens(budgetId, estimate, { optional })`

The one way a metered call is admitted: reserve, then settle. One script checks the estimate
against the account's and the site's cap and charges both or neither, so parallel reservations
cannot overshoot and a refused one never makes others look over the cap. The returned
reservation's `settle(actual)` moves the charge to the provider's reported usage, once, also when
the client resends it; unknown usage keeps the estimate, and so does a call that failed (conservative:
a failed call may still have been billed).

Estimates: an embedding is its text; a capped generation is its prompt plus `maxOutputTokens`
(`reserveGeneration`); image analysis is its prompts, `IMAGE_INPUT_TOKEN_ESTIMATE` for the
picture and its output cap.

### Chat: step admission (`#lib/server/ai/step-admission.ts`)

A chat turn's size is known only when its loop ends, so each **step** is reserved instead:
`admittedSteps(createStepAdmission(...))` is the turn's `prepareStep`, which the SDK runs right
before every model call. It reserves the step's prompt as it is about to leave (instructions,
messages so far, a fixed allowance per mounted tool) plus `MAX_TOKENS`, and the turn's
`onStepEnd` settles it to that step's reported usage. A refused step throws `AiError('budget')`
before the call: no provider request, no provider rotation, no cooldown, and the client shows
the budget message (`ai_chat_error_budget`). A step that never ends (provider failure, timeout,
a client that left) keeps its reservation; a fallback provider's attempt reserves its own steps.

### `checkUserBudget(userId)`

The AI door's cheap early refusal (`guardAiRequest`): one MGET, refused once today's spend is
at either cap. It admits nothing; the reservations above do.

### Without Redis

Every charge is also counted in process memory.

- Redis **not configured** (local development): the local count is the gate.
- A configured Redis **cannot be reached**: **optional** work (showcases, image analysis, ingest
  enrichments) is refused, because a per-instance count multiplies its budget by the number of
  instances. **Required** work (chat steps, a turn's grounding embedding, an ingest's
  embeddings) is admitted on the local count up to `OUTAGE_INSTANCE_TOKEN_CAP` per instance per
  day. During an outage the site's AI spend is bounded by that allowance times the running
  instances, not by the site cap.
- Optional means the whole call chain: an anonymous showcase's `retrieve` passes `optional: true`
  (`RetrievalOptions.optional`), so its query embedding is refused before any provider call.

### After an outage

What an instance charged while Redis failed (outage reservations, their settlements, and
settlements Redis refused) is held as **unsynced**. The first reservation that reaches Redis
again adds every unsynced amount of today to the shared account and site counts, in one round
trip ahead of its own charge, so shared admission resumes on the combined totals.
Amounts are taken out of the tally before the round trip (no race adds one twice) and put back
if it fails; a lost reply makes the totals count an amount twice, never zero times. Net refunds
and earlier days are dropped. At most 1,000 budgets wait; past that, new outage work is refused.
**Limit:** the tally is process memory. An instance that stops before Redis returns loses its
unsynced spend (bounded by `OUTAGE_INSTANCE_TOKEN_CAP`), and instances do not see each other's
outage spend until it is reconciled.

Retries stay inside one reservation and are bounded: embeddings pass `maxRetries: 0` to the SDK
under the retrieval wrapper (2 attempts for a query, 6 for an ingest batch); image analysis and
chat pass `maxRetries: 0`; the ingest generations pass `maxRetries: 1` or `0`.

---

## `BOT_DETECTION_MODE` Interaction

The token budget does not read `BOT_DETECTION_MODE` — it is always enforced. The mode flag is scoped to the captcha layer only.

---

## Where Enforced

Every site, with its mechanism, is listed in `METERED_CALL_SITES`
(`src/lib/server/ai/metered-calls.gate.test.ts`); a new model call fails that gate until it is
added. In summary:

- **Reserved before the call:** retrieval query and batch embeddings (`retrieval/embed.ts`, paid
  by the person asking, not the corpus owner), ingest context sentences and entity extraction,
  image-kit caption, image and corpus embeddings, image analysis (`imagemeta`, the image-kit
  vision call), the request-cycle AI showcase (signed-in account or the shared anonymous budget).
- **Admitted step by step:** chat and desk turns (`chat-orchestrator.ts`, every `streamText`
  call with an `admittedSteps` `prepareStep`).
- **Exempt, with reasons:** the administrator's connection test; the PIM recipe proposal,
  which no route calls.

The entry guard (`src/lib/server/ai/guard.ts`, `guardAiRequest`) reads the limiter and
`checkUserBudget` together for `/api/ai/chatbot`, `/api/ai/deskbot` and
`/api/ai/images/[id]/analyze`; when both deny, the rate-limit response answers.

**What this is not:** a bound on the provider's bill. The caps are this application's; the
provider bills what it served. See [cost-exposure-inventory.md](../../foundation/cost-exposure-inventory.md)
for the provider quotas these caps are set against.

---

## Related

- [Live showcase](/showcases/abuse/ai-budget)
