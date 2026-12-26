# Adaptive feature supply

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** pattern — build it in the target project

**Category:** Desk Workspace · **Tier:** deep · **Maturity (derived):** demonstrated (health: 4 unverified-showcase) · 0/7 invariants verified, 7 partial · **Risk:** low — a wrong choice costs waiting time, not data, as long as edits live outside the component

A workspace declares every panel and nested tool up front and supplies each one's code when it is first opened, with one deterministic rule each for discovery, supply, initialization, suspension and retention. The Desk comparison found less startup code but slower first openings, so loading everything with the page stays the better choice there.

**When to use:** Use when a workspace offers large, rarely opened panels or tools whose code weighs on startup, and an equivalent eager version can be built and measured beside it. The rules on discovery, work after close and edits hold with either supply.

**Capabilities:** feature discovery before code · code supplied on first use · unit lifecycle log · work ended on close · eager and adaptive comparison

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/adaptive-feature-supply)

## Avoid when

- The startup wait saved is less than the first-use wait added, as with a few kilobytes that need several requests; size alone does not decide
- Most units are used in most sessions: the total transfer is the same and every first opening adds a wait
- Opening must feel immediate on slow connections, or every unit must work offline after one visit
- No eager version has been measured beside it: startup bytes alone do not show whether the added states and failure path are repaid

## Alternatives

- **Eager supply: import every panel and tool with the page** — prefer when units are small, mostly used, or must open at once; the measured result for the Desk playground
- **Heavy dependency quarantine: only the one large library behind an import** — prefer when a single heavy dependency, not the number of features, makes the page large

## Docs

- `docs/blueprint/architecture/adaptive-feature-supply.md` — The five rules, the lifecycle, the measured comparison, when eager is preferable and the limits ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/architecture/adaptive-feature-supply.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/architecture/adaptive-feature-supply.md))

## Code

- `src/lib/components/desk/supply/supply-catalog.ts` — Panels, the nested tool, their commands and the code units each needs, declared without importing any of them ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/supply/supply-catalog.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/supply/supply-catalog.ts))
- `src/lib/components/desk/supply/supply-producer.ts` — The loader wrapper, reference counts, registered work and the events of each transition ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/supply/supply-producer.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/supply/supply-producer.ts))
- `src/lib/components/desk/supply/SupplyPanelHost.svelte` — One panel instance: request, load, failure and retry, mount, visibility, nested tool, close ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/supply/SupplyPanelHost.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/supply/SupplyPanelHost.svelte))
- `src/lib/components/desk/supply/supply-sessions.state.svelte.ts` — Edits held outside the components, by document ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/supply/supply-sessions.state.svelte.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/supply/supply-sessions.state.svelte.ts))
- `src/lib/components/desk/supply/supply-modules-adaptive.ts` — The adaptive half; supply-modules-eager.ts is the same shape with static imports ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/supply/supply-modules-adaptive.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/supply/supply-modules-adaptive.ts))
- `src/lib/desk/supply-log.ts` — The event contract shared by producer and inspector ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/desk/supply-log.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/desk/supply-log.ts))
- `src/lib/server/showcases/supply/supply-findings.ts` — The published figures, held to the generated report by a test ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/showcases/supply/supply-findings.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/showcases/supply/supply-findings.ts))
- `src/lib/showcases/supply/supply-adoption.ts` — The adoption rules, applied by the calculator ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/showcases/supply/supply-adoption.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/showcases/supply/supply-adoption.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/components/desk/supply/supply-producer.test.ts` — partially verifies (passed, current) · covers supplied-on-explicit-use (partly), failure-in-place (partly), work-ends-on-close (partly), retained-not-freed (partly) · claims: The producer loads a unit only when it is supplied, reports a failed load as retryable, counts open work down to zero, and labels retained code as inferred with an unknown transfer size. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/supply/supply-producer.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/supply/supply-producer.test.ts))
- unit-test `src/lib/server/showcases/supply/supply-findings.test.ts` — partially verifies (passed, current) · covers judged-against-eager (partly) · claims: The published eager and adaptive figures equal those of the generated benchmark report, and each says whether it was observed, calculated or simulated. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/showcases/supply/supply-findings.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/showcases/supply/supply-findings.test.ts))
- unit-test `src/lib/showcases/supply/supply-adoption-form.test.ts` — supports claims only (passed, current; covers no invariant) · claims: Every adoption case passes through the calculator's form unchanged; impossible inputs are refused. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/showcases/supply/supply-adoption-form.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/showcases/supply/supply-adoption-form.test.ts))
- browser-test `tests/browser/supply-calculator.spec.ts` — supports claims only (passed, current; covers no invariant) · claims: On a production build in Chromium, the calculator loads only on request and works by keyboard. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/supply-calculator.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/supply-calculator.spec.ts))
- browser-test `tests/browser/supply-desk.spec.ts` — partially verifies (passed, current) · covers declared-before-code (partly), supplied-on-explicit-use (partly), failure-in-place (partly), work-ends-on-close (partly), edits-outlive-component (partly), retained-not-freed (partly), judged-against-eager (partly) · claims: On a production build in Chromium, the eager and adaptive Desk pages complete the same task with the same result; the adaptive one fetches panel and tool code on first opening and recovers from a refused load. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/supply-desk.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/supply-desk.spec.ts))
- browser-test `tests/browser/supply-scenarios.spec.ts` — partially verifies (passed, current) · covers edits-outlive-component (partly), failure-in-place (partly) · claims: On a production build in Chromium, a warm reload reuses code and restores the edit, resetting the demo removes only its own data, and an offline adaptive page opens only units it has already loaded. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/supply-scenarios.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/supply-scenarios.spec.ts))
- browser-test `tests/browser/desk-mobile-bar.spec.ts` (1 selected test group) — partially verifies (passed, current) · covers work-ends-on-close (partly), edits-outlive-component (partly) · claims: On an emulated phone viewport, closing the sheet from More panel actions ends its work in both variants, and reopening keeps the edit. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/desk-mobile-bar.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/desk-mobile-bar.spec.ts))
- browser-test `tests/browser/supply-repeat-activation.spec.ts` (1 selected test group) — partially verifies (passed, current) · covers retained-not-freed (partly), work-ends-on-close (partly), edits-outlive-component (partly) · claims: Reopening a loaded panel and its tool shows no loading state and keeps the edit in both variants; ten quick closes and reopens leave one live panel and no work. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/supply-repeat-activation.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/supply-repeat-activation.spec.ts))

## Proof

- [`/showcases/supply`](https://www.v10r.dev/showcases/supply) — The findings page, with the calculator
- [`/showcases/supply/desk/adaptive`](https://www.v10r.dev/showcases/supply/desk/adaptive)
- [`/showcases/supply/desk/eager`](https://www.v10r.dev/showcases/supply/desk/eager)
- [`/showcases/supply/inspector`](https://www.v10r.dev/showcases/supply/inspector)

## Invariants

- `declared-before-code` [partially verified] Every unit, nested tools and their commands included, is declared by a static catalog before any of its code is requested; nothing becomes reachable only after its code has loaded.
- `supplied-on-explicit-use` [partially verified] A unit's code is requested only by an explicit action or by saved state that brings the unit back, never by a guess; startup carries only the parts the catalog declares as startup code.
- `failure-in-place` [partially verified] A failed load leaves a visible, retryable error where the unit would be; other units keep working, and a retry that succeeds mounts the unit once.
- `work-ends-on-close` [partially verified] Every listener, observer and timer a unit starts is registered; closing the unit stops all of them, and the count of work still open is checked, not assumed.
- `edits-outlive-component` [partially verified] Edits belong to the document and live outside the component, so switching, closing, reopening, a failed load and a reload keep them.
- `retained-not-freed` [partially verified] Code that has been evaluated is reported as retained after close and is reused without a transfer; a size the browser does not expose is unknown, never zero.
- `judged-against-eager` [partially verified] Adaptive supply is adopted only after a comparison with an eager twin that ends the same task in the same state, on first and repeat opening as well as startup, against bounds fixed before the run.

## Emulation notes

- Build the eager twin first from the same catalog, markup and data, and change only how a module arrives: two routes, not a parameter, or the eager imports end up in the adaptive page too.
- Take the five decisions apart. Discovery, ended work and edits outside the component are worth adopting with eager supply; only the supply decision needs the benchmark.
- Register a panel's commands from the catalog, not from its mounted component, or a tool disappears from menus until its code has loaded.
- Fix the bounds before measuring and include repeat openings: here the startup target was met, and the first opening after a reload was still slower in every comparison.
- Hand loaded code back at once instead of awaiting `import()` again: the promise settles after the click, and a Loading frame is drawn before a panel whose code is already there.
- Count requests per first use, not only bytes. Units of 4 to 7 KB that each need 4 to 7 requests lost to eager on a slow connection. Join a unit's files first, and send a small usable part with the page.

## Relationships

**References (context only, never a step)**

- [Desk workspace](desk-workspace.md) — The workspace the comparison is drawn on; the pattern needs panels and tools, not this dock.
- [Cost-Efficient Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/cost-efficient-design.md) — The method the trade is judged by: the whole operation with the same outcome, not the startup file alone.
- [Data Movement Efficiency](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/data-movement-efficiency.md) — Moved when used is its rule; here the measured price of that rule is a wait at every first use.
- [Heavy dependency quarantine](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/heavy-dependency-quarantine.md) — The narrower tool for one large library; this one decides for a set of features and their lifecycle.

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/design-philosophy.md) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Multi-client core](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/multi-client-core.md) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).
- [Component-first UI system](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/component-system.md) — UI records are built from the layered component system (component-first).

**Referenced by**

- [Desk workspace](desk-workspace.md)
- [Cost-Efficient Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/cost-efficient-design.md)


---

_Machine-readable record: `adaptive-feature-supply` in `pattern-library/registry.json`._
