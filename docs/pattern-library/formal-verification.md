---
title: "Formal verification"
description: "Prove that a specified property holds for every input a model allows, with the proof checked by a machine. Performed on the few properties whose risk earns…"
category: "Truth & Evidence"
---

# Formal verification

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** workflow — perform it as a procedure against an existing project; nothing builds on it

**Category:** Truth & Evidence · **Tier:** deep · **Maturity (derived):** planned · 0/3 invariants verified · **Risk:** low in Velociraptor (performed nowhere yet); high cost to maintain wherever it is adopted

Prove that a specified property holds for every input a model allows, with the proof checked by a machine. Performed on the few properties whose risk earns it: a specification, a proof, a link from the model to the running code, the trusted assumptions, and the empirical validation that the property is the needed one. Lean, Coq/Rocq, Isabelle, Dafny, TLA+ and SMT solvers are optional tools; Velociraptor runs none and claims no proof.

**When to use:** Perform when the input space is unbounded, a counterexample would be severe and silent (a security boundary, a protocol, money, concurrency), the property is short and stable, cheaper evidence leaves a gap the risk does not accept, and the model can be linked to the code.

**Capabilities:** machine-checked proof · specification · implementation linkage · trusted base stated

[Explore its composition, dependencies, evidence and adoption plan](/ontology/formal-verification)

## Avoid when

- The domain in use is finite and small: an exhaustive check in the build is complete for it at a fraction of the cost
- The specification is still moving (a new feature, a user interface, an exploratory design)
- The risk is low and reversible, and a failure would be visible at once
- Nothing links the model to the code, and nothing will: the proof would describe a program nobody runs
- The question is fitness for use, which no proof shows

## Alternatives

- **Exhaustive checking of a bounded domain** — prefer when every input in use can be listed and checked in the build
- **Property-based testing** — prefer when the property is easy to state and generated inputs find counterexamples cheaply
- **Model checking** — prefer when the state space of a small model, such as a protocol or a state machine, can be explored completely (here: src/lib/server/payments/attempt-lifecycle.exhaustive.test.ts)
- **Runtime enforcement (a constraint, a type, an assertion)** — prefer when the bad state can be refused wherever it occurs

## Docs

- [docs/blueprint/testing/formal-verification.md](/docs/blueprint/testing/formal-verification) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/testing/formal-verification.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/testing/formal-verification.md))

## Invariants

- `model-not-code` [not verified] A proof is reported as a proof of its model; it covers the running code only through a stated link (code extracted from the proof, code verified in place, or a check of the code against the model).
- `trusted-base-stated` [not verified] A formal claim states its specification, its trusted assumptions and the inputs it excludes; an admitted lemma, an axiom added for convenience or a solver timeout is never reported as part of a proof.
- `validation-kept` [not verified] A proof never replaces validation: the tests and the observation in use that check the property is the needed one stay.

## Emulation notes

- Start from the risk reading: write the one property that must hold for every input, and why a sample of inputs is not enough.
- Exhaust cheaper evidence first: an exhaustive check of the domain in use, property-based tests, a model checker on a small state machine.
- Keep the model the smallest abstraction that still has the property, and write every simplification down as an assumption.
- Decide the link to the code before the proof: extraction, in-place verification, or a differential test of the code against the model; without one, report the proof as about the model.
- Rerun the proof with the code and the specification, like any other evidence; a proof of an old revision is stale.

## Relationships

**References (context only, never a step)**

- [Software Assurance](/docs/pattern-library/software-assurance) — Says what a proof is evidence of and what it leaves open; this is its strongest method of verification.
- [Testing infrastructure](/docs/pattern-library/testing-infrastructure) — The cheaper evidence to exhaust first, and the tests that keep checking the code against the model and the property against its use.

**Referenced by**

- [Software Assurance](/docs/pattern-library/software-assurance)
- [Risk-Proportionate Assurance](/docs/pattern-library/risk-proportionate-assurance)


---

_Machine-readable record: `formal-verification` in `pattern-library/registry.json`._
