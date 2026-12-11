# Hotspot review: request pipeline and chat orchestration (F9, #119)

[research.md](./research.md) § Candidate 4 (E4) named two files that stand out on every churn
axis, `src/hooks.server.ts` and `src/lib/server/ai/chat-orchestrator.ts`, and said a high count
is a reason to look, not proof of a problem. This note is that look. It is a finding, not a
refactor: nothing in either file was changed.

Revision inspected: `main` at `a131ba3` (2026-12-11), full history (797 commits on `main`).

## Method

- Read both files and their immediate tests: `src/lib/server/security/handle-chain.gate.test.ts`,
  `src/lib/server/ai/chat-orchestrator.test.ts`, `src/lib/server/ai/_shared/streaming-turn.ts`.
- For each commit on `main` that touched a file, recorded the files the commit changed and the
  lines it added and removed in the hotspot. Representative commits were read hunk by hunk. The
  sample is the 40 newest commits for `hooks.server.ts` and the 30 newest for the orchestrator,
  with the last ten of each read closely.
- Timed the focused tests that guard each file.

Squash history makes one commit one goal, so commit counts measure how many goals touched a file
(research.md § 7). The table below separates the three kinds of churn E4 could not tell apart.

| Kind of churn | What it looks like | Counts against the file? |
|---|---|---|
| Squash or sweep | A repository-wide commit (hundreds of files) that edits the file in passing: migrations, comment pruning, release candidates | No |
| Legitimate cross-cutting feature | A new concern that must run on every request or every turn, so it lands in the composition point and nowhere else | No |
| Unnecessary propagation | One logical change that has to be made in more than one place inside the file, or a change that has to touch the file only because code lives there by accident | Yes |

## `src/hooks.server.ts`: retain

**Shape.** 871 lines, about 300 of them comments. One `sequence()` of 20 `Handle`s, 15 defined
inline and 4 imported from `*.hook.ts` modules (`analytics/collector`, `docs/markdown`,
`http/crawlable-address`, `http/render-budget`). The inline handles group into three planes:

| Plane | Handles and setup | Lines (approx.) |
|---|---|---|
| Measurement and transport | `requestTiming`, `requestDeadline`, `queryCensus`, `securityHeaders`, `crossSiteFormCheck`, `bodySizeFloor`, `devRouteGuard` | 230 |
| Presentation | `loadStyle`, `stripBaseLocalePrefix`, `i18n`, `consentLoader`, `debugOwnerLoader` | 230 |
| Auth | five limiters, `authCaptchaGate`, `authHandler`, `sessionPopulate`, `csrfProtection` | 330 |

**History.** 67 commits ever, 13 since 2026-09-11, 10 since 2026-11-11. The last ten:

| Commit | Kind | Lines in the file | What it did here |
|---|---|---|---|
| `5fb5121` WP-02 | Sweep (1,007 files) | +3 −12 | Comment pruning |
| `82bd031` CED-07 | Cross-cutting | +6 −1 | Session cookie test reads the shared pattern |
| `316b3dd` CED program | Cross-cutting | +11 −3 | Wires `dynamicRenderBudget`, rate-limits two log lines |
| `a0e47b6` Static-first | Cross-cutting | +10 −12 | Headers moved to `security/page-security-headers.ts`; build-time style |
| `53d8b62` Crawl cost | Cross-cutting | +2 −0 | Wires `crawlableAddressOnly` |
| `283e362` POE Stage 8 | Sweep (1,298 files) | +6 −9 | Incidental |
| `3b0e727` Auth ceremony | Auth plane | +26 −14 | Picks a limiter per auth path |
| `50a7698` Cross-site forms | Auth/transport | +32 −2 | New `crossSiteFormCheck` handle |
| `70c934e` OAuth callback | Auth plane | +8 −0 | Callback destination check |
| `ed33c54` MCP OAuth | Auth plane | +26 −1 | Machine-endpoint limiter |

**Finding.** No goal in the sample had to make one change in two places in this file, and none
touched it for a reason unrelated to the request pipeline. Per-goal edits are small (median about
10 lines) and land in one handle. Every cross-cutting goal since November either added one line
to `sequence()` and kept its logic in a `*.hook.ts` module (crawl cost, CED) or moved logic out
(static-first). This is a composition root doing its job, as `docs/system-abstraction.md`
describes. The churn is legitimate centralization, and the auth plane is the one hot area
(four of the ten goals).

Ordering is already guarded: `handle-chain.gate.test.ts` reads the `sequence()` text and asserts
the security-critical order. The gate and the orchestrator tests below run in about 4 s together,
so verification cost is not a source of friction.

**One real gap.** The four extracted hooks are importable, and two of them have their own
behaviour tests (`crawlable-address.hook.test.ts`, `render-budget.hook.test.ts`). The 15 inline
handles are not exported (except `securityHeaders`), so they are covered only by text scans
(`csrf.test.ts`, the order gate) and end-to-end runs. The defects history shows for inline
handles were presentation-plane ones a unit test would catch: `d3a8474` (prefix stripped too late
for `loadStyle`), `40d6785` (`url.search` during prerender) and the `/en//evil.com` open redirect
the order gate records. None of them is recent, so the benefit is testability, not lower churn.

**Recommendation: retain.** Do not split the file. Optional, low priority:

- **S1 (simplify, non-protected).** Move `loadStyle` and the locale pair (`stripBaseLocalePrefix`,
  `i18n`) into `*.hook.ts` modules with behaviour tests, following the existing convention
  (`architecture.gate.test.ts` already allows `*.hook.ts` adapters). Benefit: direct tests for the
  handles that have produced defects, about 230 fewer lines in the root. Risk: ordering, which the
  gate already asserts as long as the names in `sequence()` stay the same. No change to security
  headers, budgets or auth.
- **Auth plane: a decision for the human, not a recommendation.** Moving the auth handles into
  `src/lib/server/auth/*.hook.ts` would co-locate them with their limiter and grant logic, but
  `src/lib/server/auth/*` is a protected path. Every later auth-hook fix would then need the
  `authorized` label, which today it does not, because `hooks.server.ts` is unprotected. That
  trade (more review friction for security code, or the status quo) is a governance choice. This
  review does not make it.
- **Doc drift.** `docs/system-abstraction.md` says the `sequence()` has 14 stages; it has 20.

## `src/lib/server/ai/chat-orchestrator.ts`: simplify

**Shape.** 1,145 lines, about 290 of them comments. One exported function, `orchestrateChat`,
wraps `orchestrateChatInner`, which runs from line 304 to 1145 (about 840 lines):

| Part | Lines | Responsibility |
|---|---|---|
| Prelude | 304–475 | History windowing, recorded and client tool results, provider and conversation resolution, surface check, recorder, error classification closures |
| Chatbot branch | 500–794 | Compose inside the stream, metadata flushing, step admission, per-attempt `streamText`, finalize and persist, `streamTextIntoOpenMessage` |
| Desk branch | 796–1125 | Compose before the stream, harness metadata, proposals, step admission, per-attempt `streamText`, finalize and persist, `streamTextIntoOpenMessage` |
| Failure | 1126–1144 | Database and provider failures before the stream opens |

Fan-in is four (three routes and the AI topology showcase). The orchestrator test file is 1,598
lines with 17 `vi.mock` calls and 42 tests and runs in 140 ms.

**History.** 53 commits ever, 10 since 2026-09-11, 5 since 2026-11-11. The older history
(June to September) is dominated by large rewrites that moved logic out: `a95e6b7` (trace
consolidation), `b57719e` (−588), `6307c4b` and `7c57224` (−553, −568). That extraction work
produced `profile/` (`composeTurn`), `trace/recorder`, `_shared/streaming-turn.ts`,
`step-admission.ts` and `tool-leak-guard.ts`. The file has shrunk from 1,181 lines at the #80
baseline. That part of the churn was healthy.

**Finding: real propagation.** The two branches repeat the same turn mechanics: open one
assistant message by id, create a step admission, build one `streamText` call per attempt,
settle usage per step, finalize and persist (`updateMessageContent` plus `recorder.persist()`),
then `streamTextIntoOpenMessage` and `holdOpenUntil`. A change to any of these has to be made
twice. The clearest case is CED-07 (`82bd031`, +44 −43 here): moving from post-turn
`chargeTokens` to per-step `createStepAdmission` meant the same edit in both branches (the
`createStepAdmission({ budgetId, instructions, toolCount, maxOutputTokens })` block,
`admittedSteps(...)` wrapping, `admission.settle(step.usage)` and a rewritten finalizer, once per
branch). The other three recent non-trivial goals (`8c5cc6c` agentic, `283e362` POE, `5fb5121`
WP-02) also have hunks on both sides of the branch split, although that is a positional reading
and weaker evidence. This is the propagation E4 could not separate from legitimate churn, and it
sits on budget and persistence code, where a missed half is a cost or data bug.

What is not friction: the prelude is one sequential resolution of a turn's inputs, and the
surface-specific parts (chatbot metadata flushing and grounding, desk proposals and harness
metadata) are legitimately different.

**Recommendation: simplify, not split.** Extract the shared attempt-and-finalize mechanics into
one surface-agnostic helper next to `_shared/streaming-turn.ts`, called by both branches. Do not
split the file by surface now:

- The Desk is due for a full refactor (owner decision, 2026-11-19), and other work is not to be
  adapted to the current Desk. A per-surface split would build structure around the desk branch
  as it is today.
- The surface branches already delegate composition (`composeTurn`) and streaming
  (`streamTextIntoOpenMessage`). The duplication left is the mechanics between them.

Expected benefit: budget and persistence changes made once, and testable once in the helper's
own test instead of through 17 mocks. Risks: the AI budgets (step admission must still settle
every step on both surfaces), cancellation persistence (what streamed before Stop must still be
saved) and frame order (one `start`, no metadata after `finish`). All three have existing tests in
`chat-orchestrator.test.ts` (timing, persistence and framing, cancellation, desk streaming) that
the extraction must keep green unchanged.

## Proposed goals (not opened)

| Id | Goal | Size | Area | Depends on |
|---|---|---|---|---|
| H1 | Shared turn-attempt helper for chatbot and desk: step admission, per-attempt `streamText`, finalize and persist written once | One PR | `src/lib/server/ai/_shared/`, `chat-orchestrator.ts` and its test | Best paired with or after the Desk refactor; if sooner, extract only what the chatbot branch already shares with the desk, without reshaping desk behaviour |
| H2 | Extract `loadStyle` and the locale handles into `*.hook.ts` modules with behaviour tests | One PR | `src/hooks.server.ts`, `src/lib/server/style/`, `src/lib/server/http/` | None |
| H3 | Correct the stage count in `docs/system-abstraction.md` | Docs, a few lines | `docs/system-abstraction.md` | None |

H1 carries the evidence. H2 is optional. The auth-plane move is left to the human because of the
protected path.

## Limits

- Commit samples are the newest 40 and 30 commits; older history was read only for its largest
  rewrites.
- Branch attribution for `8c5cc6c`, `283e362` and `5fb5121` is by hunk position against the branch
  split at that revision, not a hunk-by-hunk reading. CED-07 was read line by line.
- "Fix" commits are a weak defect signal (research.md § 7); the three inline-handle defects named
  above are from commit subjects and the order gate's own notes.
- No runtime measurement, security testing or behaviour change was part of this review.
