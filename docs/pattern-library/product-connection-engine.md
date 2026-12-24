---
title: "Product composition engine"
description: "Reusable 3D products with typed connection ports join into an editable assembly: a framework-free core keeps definitions, occurrences, ports, couplings…"
category: "3D"
---

# Product composition engine

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** 3D · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 stale · 1 unverified-showcase) · 0/7 invariants verified, 6 partial · **Risk:** low — frontend only; plausibility checks, not engineering certification

Reusable 3D products with typed connection ports join into an editable assembly: a framework-free core keeps definitions, occurrences, ports, couplings, conduit routes and port rules apart, validates and edits them deterministically, and a thin Threlte layer renders and edits the result.

**When to use:** Use when users assemble products that connect through defined points — pipes and fittings, cables and devices, modular furniture — and the assembly must be saved, validated against port rules and edited by pointer and keyboard.

**Capabilities:** product configurator · connectable 3d parts · port compatibility rules · pipe and cable routing · assembly editor · deterministic document model

[Explore its composition, dependencies, evidence and adoption plan](/ontology/product-connection-engine)

## Avoid when

- One product on its own, viewed or customised — the model viewer and customizer patterns are enough
- The result must be engineering- or electrically-validated (sizing, pressure, load, code compliance) — this engine checks plausibility of declared data, never physics
- Parts must satisfy geometric constraints beyond face-to-face mates (distances, angles, parametric CAD) — there is no constraint solver
- A BIM model is the source of truth — edit it in a BIM toolkit and treat this as a viewer at most

## Alternatives

- **An IFC/BIM toolkit (IfcOpenShell, web-ifc) working on the IFC model directly** — prefer when the authoritative data is an IFC model that other trades also edit
- **CAD routing (SolidWorks Routing, Onshape mate connectors)** — prefer when routes need fittings catalogues, bend radii, sizing or certified drawings

## Docs

- [docs/blueprint/3d/product-composition.md](/docs/blueprint/3d/product-composition) — The full pattern: layer split, frames + IFC mapping, invariants, operations, diagnostics, scope and emulation steps ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/3d/product-composition.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/3d/product-composition.md))

## Code

- `src/lib/product-composition/` — Framework-free core: frames, standards, serialisation, resolution, networks, validation, operations, conduits ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/product-composition) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/product-composition))
- `src/lib/product-composition/README.md` — The core's boundaries and one responsibility per file ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/product-composition/README.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/product-composition/README.md))
- `src/lib/schemas/product-composition.ts` — The persisted document (Valibot), with the port-frame convention ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/schemas/product-composition.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/schemas/product-composition.ts))
- `src/lib/components/3d/composition/` — Threlte rendering and the CompositionEditor (undo, gestures, import/export) ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/components/3d/composition) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/components/3d/composition))
- `src/lib/showcases/3d/compose/` — Heating and shelving fixtures on the same engine ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/showcases/3d/compose) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/showcases/3d/compose))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/product-composition/frame.test.ts` — partially verifies (passed, current) · covers pure-deterministic-operations (partly), mates-hold (partly) · claims: invertFrame composed with a frame returns identity within 1e-8. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/product-composition/frame.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/product-composition/frame.test.ts))
- unit-test `src/lib/product-composition/standards.test.ts` — partially verifies (passed, current) · covers caller-supplied-standards (partly) · claims: portMismatches reports every broken rule in a fixed order, treats a missing match parameter as a mismatch, and applies gender only to mated ports. A registry with a duplicate standard id throws. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/product-composition/standards.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/product-composition/standards.test.ts))
- unit-test `src/lib/product-composition/serialize.test.ts` — partially verifies (passed, current) · covers pure-deterministic-operations (partly) · claims: parseComposition refuses an unknown format, an unknown key, a non-unit rotation and repeated ids with their paths, while unresolved references still parse. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/product-composition/serialize.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/product-composition/serialize.test.ts))
- unit-test `src/lib/product-composition/resolve.test.ts` — supports claims only (passed, current; covers no invariant) · claims: resolvePort follows an exposed port to its leaf composing every placement, and an unexposed inner port is unreachable. resolveComposition flattens repeated occurrences to distinct leaves with their top-level owner and terminates on a self-containing definition. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/product-composition/resolve.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/product-composition/resolve.test.ts))
- unit-test `src/lib/product-composition/network.test.ts` — supports claims only (passed, current; covers no invariant) · claims: portNetworks closes networks through passages and subassemblies, groups by standard and lists open ports, which disappear once the loop is coupled. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/product-composition/network.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/product-composition/network.test.ts))
- unit-test `src/lib/product-composition/validate.test.ts` — partially verifies (passed, current) · covers coupling-integrity (partly) · claims: validateComposition returns one finding per broken rule with a stable code and subject, sorted by code then subject; port.open is info and every other finding is an error. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/product-composition/validate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/product-composition/validate.test.ts))
- unit-test `src/lib/product-composition/operations.test.ts` (1 selected test group) — partially verifies (passed, current) · covers pure-deterministic-operations (partly), mates-hold (partly), coupling-integrity (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/product-composition/operations.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/product-composition/operations.test.ts))
- unit-test `src/lib/product-composition/operations.test.ts` (1 selected test group) — partially verifies (passed, current) · covers mates-hold (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/product-composition/operations.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/product-composition/operations.test.ts))
- unit-test `src/lib/product-composition/operations.test.ts` (1 selected test group) — partially verifies (passed, current) · covers coupling-integrity (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/product-composition/operations.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/product-composition/operations.test.ts))
- unit-test `src/lib/product-composition/operations.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers pure-deterministic-operations (partly) · claims: Waypoints insert and remove in order and are refused out of range or on a mated coupling. addOccurrence copies a definition with its nested definitions from the catalogue and refuses a duplicate id or a missing definition. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/product-composition/operations.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/product-composition/operations.test.ts))
- unit-test `src/lib/product-composition/conduit.test.ts` — partially verifies (passed, current) · covers conduit-ends-derived (partly) · claims: conduitPolyline leaves each port along its axis by CONDUIT_STUB, then runs through the stored waypoints, reporting length and bends. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/product-composition/conduit.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/product-composition/conduit.test.ts))
- unit-test `src/lib/showcases/3d/compose/compose.test.ts` (1 selected test group) — partially verifies (passed, current) · covers framework-free-core (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/showcases/3d/compose/compose.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/showcases/3d/compose/compose.test.ts))
- unit-test `src/lib/showcases/3d/compose/compose.test.ts` (1 selected test group) — partially verifies (passed, current) · covers caller-supplied-standards (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/showcases/3d/compose/compose.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/showcases/3d/compose/compose.test.ts))
- unit-test `src/lib/showcases/3d/compose/compose.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers pure-deterministic-operations (partly), conduit-ends-derived (partly), mates-hold (partly) · claims: The heating and shelving fixtures parse, round-trip byte-equal, have no error findings, and heating leaves exactly five intended ports open. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/showcases/3d/compose/compose.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/showcases/3d/compose/compose.test.ts))
- unit-test `src/lib/components/3d/composition/composition-editor.state.svelte.test.ts` — supports claims only (passed, current; covers no invariant) · claims: CompositionEditor applies an operation as one undo step, a refused one changes nothing and exposes its diagnostics, and undo returns the original document. A drag gesture re-applies to its start snapshot and ends as a single undo step; import replaces the document as one undo step and a broken file changes nothing. Coupling options mark which ports would refuse and why, and a new waypoint goes halfway along the longest run or after the selected one. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/3d/composition/composition-editor.state.svelte.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/3d/composition/composition-editor.state.svelte.test.ts))
- unit-test `src/lib/components/3d/composition/conduit-tube.test.ts` — supports claims only (passed, current; covers no invariant) · claims: filletedPath keeps straight runs as lines and turns each corner into one quadratic fillet no longer than half a neighbouring run; conduitTube draws nothing for fewer than two points. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/3d/composition/conduit-tube.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/3d/composition/conduit-tube.test.ts))
- browser-test `tests/browser/compose.spec.ts` — stale · covers mates-hold (partly) · claims: By keyboard: coupling radiator-2 to the tank adds one coupling, an added waypoint survives export -> import -> export byte-equal, and the DN 20 spare port is offered no coupling. Switching to Shelving and back keeps the work, findings show no errors, undo walks nudges back one at a time, and a gizmo drag is one undo step. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/compose.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/compose.spec.ts))
- unit-test `src/lib/product-composition/random-edits.test.ts` — partially verifies (passed, current) · covers pure-deterministic-operations (partly), conduit-ends-derived (partly), mates-hold (partly), coupling-integrity (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/product-composition/random-edits.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/product-composition/random-edits.test.ts))
- unit-test `src/lib/product-composition/operations.test.ts` (1 selected test group) — partially verifies (passed, current) · covers coupling-integrity (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/product-composition/operations.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/product-composition/operations.test.ts))
- unit-test `src/lib/product-composition/operations.test.ts` (1 selected test group) — partially verifies (passed, current) · covers pure-deterministic-operations (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/product-composition/operations.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/product-composition/operations.test.ts))

## Proof

- [`/showcases/3d/compose`](/showcases/3d/compose)

## Invariants

- `framework-free-core` [partially verified] The core imports no framework, DOM or renderer — only its schema, Valibot and Three.js math — so any caller validates a document exactly as the editor does.
- `caller-supplied-standards` [partially verified] Compatibility comes from PortStandard data the caller supplies; the core names no domain (a gate fails on heating or shelving words in its code).
- `pure-deterministic-operations` [partially verified] Operations are pure and deterministic: they return { composition, diagnostics }, never throw, refuse by returning the input unchanged, and the same edits give byte-identical documents (numbers quantised, quaternion sign fixed after quantising).
- `conduit-ends-derived` [partially verified] A coupling says which ports are joined; a conduit says where the pipe or cable runs. Conduit ends always derive from the live port frames.
- `mates-hold` [partially verified] Mates hold: a mated connect snaps the moving side's whole cluster, a move re-derives the cluster along a spanning tree with no drift, and a ring is accepted only if its mates already hold.
- `coupling-integrity` [partially verified] Removing a product removes its couplings and their conduits; no coupling joins one product to itself or the same pair twice; a mate uses its port exclusively.
- `plausibility-not-certification` [not verified] Findings mean plausibility of declared data only — never certification — and the UI says so on screen.

## Emulation notes

- Fix the port frame convention first (+Z out, +Y clocking, mate = half turn about +Y) and write the IFC mapping down before any geometry.
- Express every compatibility rule as PortStandard data; keep a grep gate for your own domain's words over the core.
- Write the scenario test on the pure core before any UI; the browser spec then replays the same steps.
- Route conduits by hand with waypoints; add auto-routing (bend-penalised A* on a voxel grid) only for obstacles, many conduits or fitting catalogues.
- Give every canvas action a keyboard path (product list, port list, partner picker, nudge buttons) and pause camera controls during gizmo drags yourself if your Threlte version does not.

## Relationships

**Composes (constituents of its solution)**

- [Threlte integration](/docs/pattern-library/threlte-integration) — optional when assemblies are shown and edited in a native 3D view: A thin Threlte layer renders the framework-free core; the core validates and edits without it.

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first); they assume it rather than build it.


---

_Machine-readable record: `product-connection-engine` in `pattern-library/registry.json`._
