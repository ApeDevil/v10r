---
title: "AI eval regression suite"
description: "A committed golden set of questions, each with the facts its recorded turn must show — citations surfaced not recalled, the right tool called, no forbidden…"
category: "AI"
---

# AI eval regression suite

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** AI · **Tier:** deep · **Maturity (derived):** demonstrated (health: 2 stale) · 2/4 invariants verified, 2 partial · **Risk:** low — the suite is advisory until the floor is raised; a flaky phrase check shows as a named failing fact, not a vague score

A committed golden set of questions, each with the facts its recorded turn must show — citations surfaced not recalled, the right tool called, no forbidden tool, an approval stop, no invented command — graded by pure functions over the turn trace, with a pass-rate floor that only rises; live runs go through the app's own routes against a local dev server.

**When to use:** Use when prompts, retrieval, tools or models change often and unit tests mock the model, so quality regressions would ship unnoticed.

**Capabilities:** ai evals · golden set · regression testing · deterministic grading · quality ratchet

[Explore its composition, dependencies, evidence and adoption plan](/ontology/ai-eval-regression-suite)

**Needs:** required llm-provider, relational-db (via turn-trace)

## Avoid when

- Turns are not recorded — without a trace of tools and citations the graders have nothing deterministic to read
- The quality question is open-ended style or tone that no fact in the trace can decide

## Alternatives

- **LLM-as-judge suites (promptfoo, Braintrust, LangSmith)** — prefer when the facts to check are judgments no trace field records, and the judge is calibrated against human labels
- **Offline retrieval benchmarks (Acc@1, Recall@k)** — prefer when only the retrieval layer changes and no model call is needed to score it

## Docs

- [docs/blueprint/ai/evals.md#ai-eval-regression-suite](/docs/blueprint/ai/evals) — Golden set, graders, floor ratchet, where it runs ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/ai/evals.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/ai/evals.md))

## Code

- `src/lib/server/ai/eval/eval-case.ts` — The case and expectation schema ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/eval/eval-case.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/eval/eval-case.ts))
- `src/lib/server/ai/eval/graders.ts` — One pure grader per expectation kind ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/eval/graders.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/eval/graders.ts))
- `src/lib/server/ai/eval/scorecard.ts` — Case pass, run pass rate, floor check ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/eval/scorecard.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/eval/scorecard.ts))
- `src/lib/server/ai/eval/run-eval.ts` — HTTP client over the app's own routes; runEval ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/eval/run-eval.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/eval/run-eval.ts))
- `src/lib/server/ai/eval/golden-cases.json` — The golden set ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/eval/golden-cases.json) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/eval/golden-cases.json))
- `scripts/ai/eval.ts` — bun run ai:eval [--check] ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/ai/eval.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/ai/eval.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/ai/eval/graders.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers deterministic-checks (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/eval/graders.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/eval/graders.test.ts))
- unit-test `src/lib/server/ai/eval/graders.test.ts` (1 selected test group) — stale · covers floor-never-lowers (partly), unobtainable-case-fails (partly), deterministic-checks (partly) · claims: A case passes only when every expectation passes, and the scorecard records provider/model pairs from the trace. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/eval/graders.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/eval/graders.test.ts))
- unit-test `src/lib/server/ai/eval/golden-cases.test.ts` — verifies (passed, current) · covers tools-on-surface, floor-never-lowers (partly) · claims: The golden set parses with unique ids, follow-ups appear only on chatbot cases, and repeat-press expectations require a resend. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/eval/golden-cases.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/eval/golden-cases.test.ts))
- unit-test `src/lib/server/ai/eval/run-eval.test.ts` (1 selected test group) — partially verifies (passed, current) · covers unobtainable-case-fails (partly) · claims: Against a stand-in HTTP server, the runner posts to the surface endpoint with the session cookie and CSRF header and grades the recorded trace. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/eval/run-eval.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/eval/run-eval.test.ts))
- unit-test `src/lib/server/ai/eval/run-eval.test.ts` (1 selected test group) — stale · claims: A scripted follow-up presses the Button the thread shows, grades each turn on its own, and resends the identical press body to grade the refusal. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/eval/run-eval.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/eval/run-eval.test.ts))
- unit-test `src/lib/server/ai/eval/run-eval.test.ts` (1 selected test group) — verifies (passed, current) · covers unobtainable-case-fails · claims: A refused case fails with its reason and the next one still runs ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/eval/run-eval.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/eval/run-eval.test.ts))

## Invariants

- `deterministic-checks` [partially verified] Every expectation is a deterministic check over the recorded turn; no model grades a model.
- `tools-on-surface` [verified] A tool a case expects to run exists on its surface; a tool it forbids exists somewhere in the manifest, so a forbidden name can never be a typo.
- `floor-never-lowers` [partially verified] A run passes only at or above the committed floor and with every case the baseline lists as passing; the floor never moves down.
- `unobtainable-case-fails` [verified] A case whose turn cannot be obtained fails with its reason and the run continues.

## Emulation notes

- Grade the trace (tools, citation matches, outcome), not the prose — those facts are stable across runs where wording is not.
- Run evals through the app's real endpoints as a signed-in user, so the graded turn is exactly what a user's turn records.
- Start the floor at the first honest run and log every raise; a floor set by hope fails the first time and gets ignored.
- Store the ids that passed beside the floor: a rate hides one case breaking while another starts to pass, and a deleted failing case raises it.
- Give every case a fact that silence fails, such as the outcome; forbidden tools and phrases alone pass on an empty answer.
- Refuse an empty question set and a repeated case id when the set is loaded: each can hide a failing case.

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Turn trace and turn graph](/docs/pattern-library/turn-trace) — Every expectation is a deterministic check over a recorded turn trace.

**References (context only, never a step)**

- [Performance budget and ratchet](/docs/pattern-library/performance-budget-ratchet) — Its pass-rate floor follows the same only-tighten discipline as a budget ratchet; neither needs the other.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.


---

_Machine-readable record: `ai-eval-regression-suite` in `pattern-library/registry.json`._
