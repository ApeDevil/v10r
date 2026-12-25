---
title: "Main-thread budget"
description: "Expensive browser work moves off the main thread only where measurement justifies it: cheap stays inline, noticeable CPU work goes to a Web Worker, and WASM…"
category: "Runtime Velocity"
---

# Main-thread budget

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Runtime Velocity · **Tier:** deep · **Maturity (derived):** demonstrated (health: 2 unverified-showcase) · 0/4 invariants verified, 1 partial · **Risk:** medium — a worker boundary is a serialization contract

Expensive browser work moves off the main thread only where measurement justifies it: cheap stays inline, noticeable CPU work goes to a Web Worker, and WASM is reached for last — benchmarked against a line-for-line JS implementation including transfer cost.

**When to use:** Use for large parsing, image processing, graph layout, data crunching or expensive editor operations — anything that would otherwise block input and rendering.

**Capabilities:** web workers · wasm · compute isolation · main thread · responsiveness

[Explore its composition, dependencies, evidence and adoption plan](/ontology/main-thread-budget)

**Needs:** required web-worker · optional wasm-toolchain

## Avoid when

- The operation is cheap or unmeasured — it stays on the main thread until a number justifies a worker
- Serializing and transferring the payload costs about as much as the compute the worker would save
- The work is server-side or scheduled — that is a background job, not a Web Worker

## Alternatives

- **reduce the data or work before moving it** — prefer when the input can be shrunk, sampled or paged so the operation stops blocking on its own
- **keep it inline on the main thread** — prefer when measurement shows the operation does not noticeably block input or rendering
- **a Web Worker running plain JavaScript, without WASM** — prefer when a WASM kernel has not beaten a line-for-line JS implementation with transfer cost included

## Docs

- [docs/blueprint/velocity/runtime.md#main-thread-budget--compute-isolation](/docs/blueprint/velocity/runtime) — The decision hierarchy and what a benchmark must include ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/velocity/runtime.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/velocity/runtime.md))
- [docs/blueprint/architecture/workers.md](/docs/blueprint/architecture/workers) — The worker implementation ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/architecture/workers.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/architecture/workers.md))

## Code

- `src/lib/workers/model-evaluator.ts` — A worker behind one promise per job, cancelled with terminate() ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workers/model-evaluator.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workers/model-evaluator.ts))
- `src/lib/wasm/` — Vendored Rust kernel, loaded via ?url with explicit init ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/wasm) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/wasm))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/wasm/kernel-parity.test.ts` — partially verifies (passed, current) · covers parity-before-speed (partly) · claims: The vendored kernel_bg.wasm compiles from bytes and runs under Node. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/wasm/kernel-parity.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/wasm/kernel-parity.test.ts))
- unit-test `src/lib/wasm/filters.test.ts` — supports claims only (passed, current; covers no invariant) · claims: The JavaScript reference filters give known values, and the benchmark statistics are tested as pure functions. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/wasm/filters.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/wasm/filters.test.ts))

## Proof

- [`/showcases/workers`](/showcases/workers)
- [`/showcases/wasm`](/showcases/wasm)

## Invariants

- `compute-not-blocking-input` [not verified] Heavy compute does not unnecessarily block user input.
- `boundaries-justified-measured` [not verified] Worker and WASM boundaries are justified by measurement, not by expectation.
- `transfer-cost-benchmarked` [not verified] Serialization and transfer costs are inside the benchmark — without them a WASM comparison measures two different problems.
- `parity-before-speed` [partially verified] Parity between the fast implementation and the reference one is proven before speed is claimed.

## Emulation notes

- Pin the worker output format explicitly (`worker.format: 'es'`); a dev/prod format difference is a trap that only appears in the production build.
- Vendor WASM artifacts rather than building them at install time: the toolchain is a much larger dependency than the output, and the build can run in an ephemeral container instead.
- Cancel with `terminate()`, and give a silent worker a time limit: neither an endless loop nor a lost message reports itself.

## Relationships

**Referenced by**

- [Data Computation Efficiency](/docs/pattern-library/data-computation-efficiency)


---

_Machine-readable record: `main-thread-budget` in `pattern-library/registry.json`._
