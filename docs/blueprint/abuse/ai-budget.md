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

### `checkUserBudget(userId)`

Call at request entry — before any expensive model invocation:

```typescript
import { checkUserBudget } from '#lib/server/ai/budget.ts';

const budget = await checkUserBudget(userId);
if (!budget.allowed) return decisionResponse(budget);
```

Returns a `Decision`. On denial, `retryAfterMs` is set to milliseconds until UTC midnight so the client can show an accurate reset time.

**Redis-unavailable behavior:**

Every charge is also counted in process memory. When Redis is unconfigured, out of quota or unreachable, the gate reads that local count (any environment). It is per instance, so a user spread across instances can overshoot the cap, but the cap still binds and chat keeps working. Refusing every AI request because the free Upstash quota ran out would protect the bill by deleting the feature.

### `chargeTokens(userId, tokens)`

Call once the model is done, while the response is still open (the chatbot's post-text stage runs it alongside the message backfill, before `finish`):

```typescript
import { chargeTokens } from '#lib/server/ai/budget.ts';

// After the model's total usage is known, before the stream closes:
await chargeTokens(userId, usage.totalTokens);
```

One pipelined Redis round trip: `INCRBY` + `EXPIRE` (the TTL retires the key with its day). It sits on the answer path between the last token and `finish`, so it is one hop, not two.

---

### `reserveTokens(budgetId, estimate, { optional })`

For a call whose size is known before it runs: an embedding (its text), a capped generation
(its prompt plus `maxOutputTokens`, via `reserveGeneration`), an image (a fixed estimate). One
pipelined round trip charges the estimate to the account and the site; if either total is now
past its cap the charge is taken back and the call is refused. Parallel reservations see each
other's charges, so they cannot overshoot. The returned reservation's `settle(actual)` moves
the charge to the provider's reported usage; unknown usage keeps the estimate, and so does a
call that failed (conservative: a failed call may still have been billed).

`optional: true` marks work the feature can do without (a showcase embedding, an ingest's
context sentences or entity graph). When a configured Redis cannot be reached, optional work is
refused rather than admitted on one instance's count; required work (a chat turn's grounding,
an ingest's embeddings) is admitted on the local count, as chat is.

Retries stay inside one reservation and are bounded: embeddings pass `maxRetries: 0` to the SDK
under the retrieval wrapper (2 attempts for a query, 6 for an ingest batch); generations pass
`maxRetries: 1` or `0`.

---

## Check-Then-Charge Caveat

Chat cannot be reserved up front: its size is known only when the loop ends. The gate and charge
are not atomic, so a burst of N parallel requests can each pass `checkUserBudget` before any
has called `chargeTokens`, and the daily total can overshoot by up to `N × MAX_TOKENS` per step
before the cap engages. The per-account rate limit bounds N. Image analysis (`imagemeta`, the
image-kit vision call) uses the same pattern, with one call per request.

---

## `BOT_DETECTION_MODE` Interaction

The token budget does not read `BOT_DETECTION_MODE` — it is always enforced when Redis is available. The mode flag is scoped to the captcha layer only.

---

## Where Enforced

Every site, with its mechanism, is listed in `METERED_CALL_SITES`
(`src/lib/server/ai/metered-calls.gate.test.ts`); a new model call fails that gate until it is
added. In summary:

- **Reserved before the call:** retrieval query and batch embeddings (`retrieval/embed.ts`, paid
  by the person asking, not the corpus owner), ingest context sentences and entity extraction,
  image-kit caption, image and corpus embeddings, the request-cycle AI showcase (signed-in
  account or the shared anonymous budget).
- **Checked, then charged:** chat and desk turns, image analysis.
- **Exempt, with reasons:** the administrator's connection test; the PIM recipe proposal,
  which no route calls.

- **Shared AI entry guard** (`src/lib/server/ai/guard.ts`, `guardAiRequest`): `checkUserBudget` runs in the auth → `aiConfigured` → (rate-limit ∥ budget) preamble shared by the AI routes (`/api/ai/chatbot`, `/api/ai/deskbot`, `/api/ai/images/[id]/analyze`), before the AI work starts. The limiter and the budget are read concurrently; when both deny, the rate-limit response answers. On a budget denial alone, returns `decisionResponse(budget)` (429).
- **Chat orchestrator** (`#lib/server/ai/chat-orchestrator.ts`): `chargeTokens(userId, inputTokens + outputTokens)` in the chatbot's post-text stage (`afterText`, together with the message backfill and the token-total refresh, all awaited before `finish`) and in the deskbot/fallback `onFinish`.

The gate sits in the entry guard because the chatbot grounds every turn (forced tool-provider routing + per-turn retrieval), so the cost floor per request is higher — the budget is checked before any model work begins, and the single guard keeps the rejection identical across every AI route.

---

## Related

- [Live showcase](/showcases/abuse/ai-budget)
