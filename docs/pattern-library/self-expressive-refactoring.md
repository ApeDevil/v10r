---
title: "Self-Expressive Refactoring"
description: "Transform an existing codebase into a self-expressive one in bounded, behaviour-preserving increments: discover the architecture and intent, name each concept…"
category: "Truth & Evidence"
---

# Self-Expressive Refactoring

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** workflow — perform it as a procedure against an existing project; nothing builds on it

**Category:** Truth & Evidence · **Tier:** deep · **Maturity (derived):** implemented · 0/9 invariants verified · **Risk:** medium — a behaviour-preserving discipline; a careless rename or move can change public semantics, which the entry conditions, the behaviour check and the stop criteria guard against

Transform an existing codebase into a self-expressive one in bounded, behaviour-preserving increments: discover the architecture and intent, name each concept once, express it in structure, encode rules in declarations, constraints and tests, prune what they now hold, verify, and hand the area to continuous cultivation. Each increment touches one concept, is accepted on its own evidence and reverts whole; known behaviour is kept, unknown intent is recorded as a question, and defects are reported rather than fixed inside the refactor.

**When to use:** Perform on a legacy or grown codebase that will keep being read and changed, where meaning lives in narration, convention or memory rather than in names, structure, declarations and tests, and the behaviour to keep can be held by a check or characterized first.

**Capabilities:** incremental legacy transformation · behaviour-preserving refactoring · characterization before change · intent versus implementation · rename without aliases · stop and rollback criteria · hand-over to cultivation

[Explore its composition, dependencies, evidence and adoption plan](/ontology/self-expressive-refactoring)

## Avoid when

- The code is about to be retired or replaced
- A behaviour change, feature or bug fix is the real goal: do that as its own change, before or after
- Nobody can say what the code is meant to do and nothing records it: establish intent or characterize behaviour first, change nothing else
- Generated or vendored code: its generator or upstream owns it
- A big-bang rewrite is wanted under this name

## Alternatives

- **Rewrite or replace the module** — prefer when the code is small, its behaviour is fully specified by tests, and replacing it is cheaper than reshaping it
- **Leave it as it is and wrap it behind a named boundary** — prefer when the code is stable, rarely changed and due for retirement
- **Opportunistic cleanup within feature work only** — prefer when the codebase is already mostly self-expressive and Cultivation alone keeps it so

## Docs

- [docs/foundation/self-expressive-refactoring.md](/docs/foundation/self-expressive-refactoring) — The seven stages, entry conditions, one increment (choosing, ordering, acceptance, stop and rollback), examples from this repository, evidence and limits, other stacks ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/foundation/self-expressive-refactoring.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/foundation/self-expressive-refactoring.md))
- [docs/foundation/self-expressive-project.md#cultivation](/docs/foundation/self-expressive-project) — The continuous care the sequence hands an area over to ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/foundation/self-expressive-project.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/foundation/self-expressive-project.md))

## Code

- `src/lib/ced/reference-architecture-cost.ts` — Express: a unit note moved into the name KB_PER_GB (#190) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/ced/reference-architecture-cost.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/ced/reference-architecture-cost.ts))

## Invariants

- `increment-bounded` [not verified] Each increment changes one concept toward its owner, is one reviewable change accepted on its own evidence, and reverts whole; there is no rewrite step.
- `behaviour-preserved` [not verified] An increment keeps the implemented behaviour and every public semantic (interface, response, stored format, identifier, URL); a behaviour change is a separate goal.
- `characterize-first` [not verified] Behaviour an increment must keep is held by a test, a gate or a compiler comparison before the change; where none holds it, characterization tests come first and change nothing else.
- `intent-not-inferred` [not verified] A refactor never decides intended behaviour: contradictions and candidate defects are reported to their owners, and a concept whose intent is unknown is not renamed or reshaped until it is known.
- `one-name-everywhere` [not verified] A concept is named from the canonical vocabulary before it is moved, and a rename reaches every reference, string contract and document, with no alias for the old name.
- `knowledge-retained` [not verified] Nothing is pruned until a nearer owner holds what it carried; in doubt it stays, and comment pruning follows the comment-free rule and its exceptions.
- `boundaries-respected` [not verified] Protected, separately authorized, generated, vendored, checksum-pinned and concurrently edited files are listed before an increment and left out, each with its reason.
- `claims-measured` [not verified] Results are reported as what was measured; no rename, comment or file count is a target, and comprehension or agent efficiency is claimed only when measured.
- `ends-in-cultivation` [not verified] An area is finished when its rules are held by gates or written review questions and new work enters through continuous cultivation.

## Emulation notes

- Point to the sequence once from the agent instructions file and keep the stages in one document; the doctrine of what a healthy codebase looks like stays its own owner.
- Before the first increment in an area, write down its baseline, its boundaries and exclusions, and the open questions about intent; an area without checks starts with characterization tests only.
- Choose one concept per increment, where friction is real (a commented literal, a second name, a second copy of a fact), and order increments by dependency: characterize, name, move, consolidate, prune, then gate.
- Rename with the language server without aliasing, then sweep the words it cannot see (documents, contract strings, test titles), then run every gate.
- Bind a moved rule with one focused test over both consumers and mutate the code once to see it fail; prove a comment-only change by comparing syntax trees with comments stripped.
- Report each increment as removed, renamed, moved, retained and excluded, with findings listed apart; a review that changes nothing is a finished increment.
- Do not take a lower complexity score for easier reading: in one trial (#424) splitting a function took it from 29 to 6 and fresh readers were neither more accurate nor faster, because what they needed lay in other files. Count the files a change needs first.

## Relationships

**References (context only, never a step)**

- [Comment-Free Codebase](/docs/pattern-library/comment-free-codebase) — Stage Prune applies it for comments: its rule, exceptions and behaviour check decide which comment goes once a name, type or test holds what it said.
- [Source-of-truth gate](/docs/pattern-library/source-of-truth-gate) — Stage Encode ends where this begins: one owner per fact, every other copy read from it or bound by a drift test.
- [Software Assurance](/docs/pattern-library/software-assurance) — Stage Verify claims only what its evidence shows, and the split between verified implemented behaviour and intended behaviour comes from it.
- [Risk-Proportionate Assurance](/docs/pattern-library/risk-proportionate-assurance) — How much evidence an increment needs before it is accepted: characterization and a mutation check where a rule moves, a compiled-output comparison where only comments change.
- [Docs navigation hubs](/docs/pattern-library/docs-nav-hubs) — Stage Discover reads the hubs to find each concept's owner, and decisions the code cannot hold go into hub-routed documents.


---

_Machine-readable record: `self-expressive-refactoring` in `pattern-library/registry.json`._
