---
title: "WebAssembly compute kernel"
description: "Rust crate compiled to wasm in an ephemeral container, artifacts vendored into src/lib/wasm/kernel/, loaded via ?url + explicit init with zero Vite plugins…"
category: "Architecture & Request Pipeline"
---

# WebAssembly compute kernel

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Architecture & Request Pipeline · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** low — browser-only compute, no external services; rebuilds need only podman

Rust crate compiled to wasm in an ephemeral container, artifacts vendored into src/lib/wasm/kernel/, loaded via ?url + explicit init with zero Vite plugins, benchmarked honestly against a line-for-line JS twin with a vitest parity gate.

**When to use:** Reach for it when a browser workload is compute-dense over typed data (convolution, physics, hashing) and the data can stay resident in wasm linear memory — and to see why string-heavy or per-call-copy workloads should stay in JS.

**Capabilities:** wasm compute offload · honest benchmarking

[Explore its composition, dependencies, evidence and adoption plan](/ontology/wasm-compute-kernel)

**Needs:** required wasm-toolchain · conditional container-host (when the same kernel also runs as a separately deployed evaluation service)

## Avoid when

- The work is one cheap operation per element: copying in and out costs more than it saves
- Sizes come from untrusted input and nothing bounds them first: the kernel checks none, and an overflowing size is silently empty
- The module stays loaded on the page: its memory never shrinks, so large buffers belong in a worker that can be stopped

## Alternatives

- **Plain JavaScript over typed arrays in a worker** — prefer when a warmed JIT already meets the frame or latency budget
- **A WebGPU compute shader** — prefer when the same arithmetic runs over millions of elements in parallel and WebGPU is available
- **A better algorithm in plain JavaScript** — prefer when the work per element can stop growing with the window, as running sums do for a blur: 29 ms against 170 ms for the vendored kernel

## Docs

- [docs/blueprint/architecture/wasm.md](/docs/blueprint/architecture/wasm) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/architecture/wasm.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/architecture/wasm.md))

## Code

- `crates/kernel/src/lib.rs` — The Rust kernel — resident buffers, scalars-only boundary, deliberate marshalling counter-example. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/crates/kernel/src/lib.rs) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/crates/kernel/src/lib.rs))
- `src/lib/wasm/index.ts` — The loader: ?url + init({ module_or_path }), dynamic import, singleton — no Vite plugins. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/wasm/index.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/wasm/index.ts))
- `src/lib/wasm/filters.ts` — Line-for-line JS twins of the kernel; integer math keeps both engines byte-identical. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/wasm/filters.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/wasm/filters.ts))
- `src/lib/wasm/kernel-bench.worker.ts` — Worker shell — handler installed synchronously, counterbalanced warm-up/timed protocol. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/wasm/kernel-bench.worker.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/wasm/kernel-bench.worker.ts))
- `scripts/wasm/build.sh` — Ephemeral rust: container build; digest-pinned image + rust-toolchain.toml + Cargo.lock + bindgen version; emits the freshness manifest. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/wasm/build.sh) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/wasm/build.sh))
- `scripts/perf/compute-location/README.md` — Where the work belongs: algorithm, then page, worker, WebAssembly, by size ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/perf/compute-location/README.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/perf/compute-location/README.md))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/wasm/kernel-parity.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: The committed kernel_bg.wasm, compiled from bytes read off disk under Node, produces byte-identical output to the JS twins for grayscale, box blur at radii 1, 3 and 7, and five rounds of scaling on both the copied and the resident lane. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/wasm/kernel-parity.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/wasm/kernel-parity.test.ts))
- unit-test `src/lib/wasm/kernel-manifest.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: The sha256 of every input and output listed in build-manifest.json equals the recorded hash, and the wasm-bindgen version and rust image string agree between Cargo.toml, build.sh and the manifest. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/wasm/kernel-manifest.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/wasm/kernel-manifest.test.ts))
- unit-test `src/lib/wasm/filters.test.ts` — supports claims only (passed, current; covers no invariant) · claims: The JS twins compute integer Rec.601 grayscale preserving alpha, an identity box blur at radius 0, a uniform image staying uniform, truncating (not rounding) integer division, and exact f32 scaling on representable data. checksum matches the published FNV-1a vector and distinguishes frames differing in one byte; makeTestImage is deterministic with full alpha. The bench statistics helpers compute median (odd, even, empty), min/median/max summaries and per-round stage totals. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/wasm/filters.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/wasm/filters.test.ts))
- unit-test `scripts/perf/compute-location/compute-location.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: Every engine compared draws the same picture. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/perf/compute-location/compute-location.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/perf/compute-location/compute-location.test.ts))
- unit-test `src/lib/wasm/kernel-parity.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: Growing memory detaches earlier views while a fresh view keeps the data, freed memory is reused, a refused allocation traps without spoiling later kernels, and an overflowing size yields an empty buffer. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/wasm/kernel-parity.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/wasm/kernel-parity.test.ts))

## Proof

- [`/showcases/wasm`](/showcases/wasm)

---

_Machine-readable record: `wasm-compute-kernel` in `pattern-library/registry.json`._
