---
title: "Testing with simulated users"
description: "Invented people try a feature first: many at once, click by click, then a few AI users."
category: "Truth & Evidence"
---

# Testing with simulated users

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

**Kind:** workflow — perform it as a procedure against an existing project; nothing builds on it

**Category:** Truth & Evidence · **Tier:** deep · **Maturity (derived):** demonstrated (health: 3 not-run) · 0/6 invariants verified, 2 partial · **Risk:** low — runs beside the product on invented people; the danger is reading an AI user's remark as a person's opinion

Try a feature with invented people before real ones, cheapest first. A crowd of scripted people acts at the same moment and shows whether the rules hold; click paths do each main task in a real browser within a budget; then a few AI users with a goal and only a browser report where they got stuck. The first two are verification. The third only hints at fitness for use and never replaces trying it with real people.

**When to use:** Perform on a feature that several people use together or whose interface is new or changed: posting, reporting, sharing, deciding, booking. The scripts alone are a good first step and may be all a feature needs.

**Capabilities:** scripted crowd · click budget · AI users with a browser only · findings replayed · planted broken rules

[Explore its composition, dependencies, evidence and adoption plan](/ontology/testing-with-simulated-users)

**Needs:** optional llm-provider · v10r's implementation uses relational-db

## Avoid when

- The question is whether people want or enjoy it: only real people answer that
- The feature has one user, no shared state and one obvious control: ordinary tests are enough
- Colours, icons, layout or motion are in question: the AI users read text and see none of them
- It would run against a live site or real people's data

## Alternatives

- **Moderated sessions with a few real people** — prefer when they can be found: they answer what this only hints at
- **A load test** — prefer when the question is speed or capacity, which a crowd on one machine does not show
- **Browser specs with pretend answers** — prefer when one control or state of one page is in question

## Docs

- [docs/foundation/software-assurance.md#evidence-in-velociraptor](/docs/foundation/software-assurance) — What each of the three covers and leaves open ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/foundation/software-assurance.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/foundation/software-assurance.md))
- [docs/blueprint/testing/strategy.md](/docs/blueprint/testing/strategy) — Where they stand beside the test lanes ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/testing/strategy.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/testing/strategy.md))

## Code

- `tests/crowd/README.md` — The crowd, its seed and its broken rules ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/crowd/README.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/crowd/README.md))
- `tests/crowd/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/tests/crowd) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/tests/crowd))
- `tests/click-paths/README.md` — What counts as a click, and the budgets ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/click-paths/README.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/click-paths/README.md))
- `tests/click-paths/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/tests/click-paths) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/tests/click-paths))
- `tests/scouts/README.md` — The AI users: roles, sorting what they say, and their limits ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/scouts/README.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/scouts/README.md))
- `tests/scouts/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/tests/scouts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/tests/scouts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `tests/crowd/crowd.test.ts` — partially verifies (passed, current) · covers check-proved-to-fail (partly) · claims: One seed gives one order of people for a gathering, and another seed another. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/crowd/crowd.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/crowd/crowd.test.ts))
- unit-test `tests/scouts/scouts.test.ts` — partially verifies (passed, current) · covers browser-and-nothing-else (partly) · claims: An AI user reads the page as text without addresses, a long page in parts, and after an action only what changed. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/scouts/scouts.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/scouts/scouts.test.ts))
- workflow-run `tests/crowd/run.ts` — not executed · covers check-proved-to-fail (partly) · claims: Nine gatherings on Tribe held in 18.6 s after start-up. The crowd found a real defect: deleting an account while its owner posted could deadlock and leave the account in place. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/crowd/run.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/crowd/run.ts))
- workflow-run `tests/click-paths/click-paths.spec.ts` — not executed · covers check-proved-to-fail (partly), confirmed-becomes-script (partly) · claims: 44 of 44 passed on the production build: Tribe's main tasks on desktop, phone and by keyboard alone, within their budgets. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/click-paths/click-paths.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/click-paths/click-paths.spec.ts))
- workflow-run `tests/scouts/send.ts` — not executed · covers browser-and-nothing-else (partly), scripts-before-ai-users (partly), replayed-before-it-counts (partly) · claims: The first run found two defects that no script had looked for; the second, after the fixes, found none, and all eight reached the feature at the first press instead of losing two on the way. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/scouts/send.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/scouts/send.ts))

## Invariants

- `scripts-before-ai-users` [not verified] The AI users start only after the crowd and the click paths have passed; what a script finds needs no AI.
- `browser-and-nothing-else` [partially verified] An AI user has a browser and nothing else: no shell, no files, no source code, and no hint where a control is.
- `replayed-before-it-counts` [not verified] What an AI user reports counts as a finding only after it was replayed on the app; everything else is an opinion or a fault of the tool, and is reported as such.
- `confirmed-becomes-script` [not verified] A confirmed finding becomes a script that fails without the fix.
- `check-proved-to-fail` [partially verified] Each scripted check is shown to fail: every gathering of the crowd has a rule that is taken out on purpose, and a longer path or a control without a name breaks the click paths.
- `question-stated` [not verified] A report says which question each result answers and never presents an AI user's words as what people feel.

## Emulation notes

- Begin with the crowd and the click paths. They cost no tokens, repeat, and found defects by themselves; add AI users when an interface is new or changed.
- Another project supplies a local world, the main tasks of one feature with a click budget each, the rules that must hold afterwards, and an element that says a page has started.
- Expected cost of the AI users: eight of them with the cheapest model took 45,000 to 72,000 newly read tokens a run, 384,000 to 656,000 from cache and 13,000 to 19,000 written, in about 90 seconds. The scripts take one to two minutes and no tokens.
- Give a role a goal and limits in two or three sentences, never the way. A few that differ (new, signed out, hostile, wronged, without a mouse) notice more than many alike.
- Let them come in waves, so a later one meets what an earlier one left behind.
- Check the crowd's outcome in the database as well as in the answers, print the seed, and find controls in click paths by role and visible name, never by test ids.
- Say how far it has been tried: in v10r on one feature, Tribe, in Chromium. Two runs of AI users differ, so one remark is a hint and not a count.

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Local world](/docs/pattern-library/local-world) — All three steps need the running app with invented people and nothing real within reach.

**References (context only, never a step)**

- [Software Assurance](/docs/pattern-library/software-assurance) — Says which question each step answers: the crowd and the click paths verify, the AI users give a weak hint for validation.
- [Testing infrastructure](/docs/pattern-library/testing-infrastructure) — The cheaper checks that come first; a rule one test can hold needs no crowd.
- [Performance scenario harness](/docs/pattern-library/scenario-harness) — Its counterpart for slow and failing services: it makes the surroundings adverse, this one the people.


---

_Machine-readable record: `testing-with-simulated-users` in `pattern-library/registry.json`._
