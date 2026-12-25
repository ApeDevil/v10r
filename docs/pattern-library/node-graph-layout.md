---
title: "Node graphs"
description: "D3-powered network, tree, DAG, Sankey, and knowledge-graph layout components, rendered as SVG by Svelte while D3 only computes positions."
category: "Data Viz"
---

# Node graphs

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Data Viz · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** low — frontend only

D3-powered network, tree, DAG, Sankey, and knowledge-graph layout components, rendered as SVG by Svelte while D3 only computes positions.

**When to use:** Use when visualizing relationships, hierarchies, or flow volumes between entities as a node graph.

**Capabilities:** force-directed layout · tree/dag layout · sankey flow

[Explore its composition, dependencies, evidence and adoption plan](/ontology/node-graph-layout)

## Avoid when

- The graph has thousands of nodes: every mark is an SVG element and layout runs on the main thread
- The user edits the graph by dragging and connecting nodes: use the @xyflow diagrams of data-visualization
- The graph can hold a cycle, or must run in another direction than left to right: the layered layout does neither

## Alternatives

- **ELK (elkjs) or Dagre** — prefer when nodes have ports, nested groups or mixed sizes

## Docs

- [docs/stack/capabilities/viz.md](/docs/stack/viz) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/stack/capabilities/viz.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/stack/capabilities/viz.md))

## Code

- `src/lib/components/viz/graph/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/components/viz/graph) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/components/viz/graph))
- `src/lib/components/viz/graph/dag/dag-layout.ts` — Imports d3-dag lazily: a static import fails the build ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/viz/graph/dag/dag-layout.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/viz/graph/dag/dag-layout.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/components/viz/graph/dag/dag-layout.test.ts` — supports claims only (passed, current; covers no invariant) · claims: The DAG layout places every node, isolated ones included, ends on cycles, two-way pairs and self-loops with every other edge drawn, gives the same data the same picture, and switches to a cheap crossing pass above 150 edges. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/viz/graph/dag/dag-layout.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/viz/graph/dag/dag-layout.test.ts))

## Proof

- [`/showcases/viz/graphs`](/showcases/viz/graphs)

## Relationships

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first); they assume it rather than build it.


---

_Machine-readable record: `node-graph-layout` in `pattern-library/registry.json`._
