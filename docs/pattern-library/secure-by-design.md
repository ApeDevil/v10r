---
title: "Secure by Design"
description: "Seven questions to ask before something new can be attacked."
category: "Architecture & Request Pipeline"
---

# Secure by Design

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation._

**Kind:** principle — apply it to the work; it builds nothing and is never a step to build first

**Category:** Architecture & Request Pipeline · **Tier:** light · **Maturity (derived):** planned · **Risk:** low — a review discipline; seven good answers describe a design and do not show that the code follows it

Security is decided when a change is designed, not when it is reviewed. Seven questions in order (remove, identify, limit, protect, contain, replace, prove): an answer higher up makes the ones below it smaller, and an answer that does not hold is written down as a gap instead of left out.

**When to use:** Read before a change adds a connection to another system, a secret, an endpoint or stored personal data, and before choosing a library that signs or encrypts.

**Capabilities:** security design review · seven security questions · written security gaps

[Explore its composition, dependencies, evidence and adoption plan](/ontology/secure-by-design)

## Avoid when

- Nothing crosses and nothing is kept: a layout, a text, a calculation in the browser on data that stays there
- An existing crossing is used unchanged: only Limit and Prove need an answer for the new data

## Alternatives

- **An outside security review or a penetration test** — prefer when the design stands and the question is what its authors did not think of; it adds to the seven questions and does not replace them

## Docs

- [docs/foundation/secure-by-design.md](/docs/foundation/secure-by-design) — The seven questions with a good and a bad example each, and when not to ask them all ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/foundation/secure-by-design.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/foundation/secure-by-design.md))
- [docs/blueprint/security/threat-model.md](/docs/blueprint/security/threat-model) — What is worth attacking here, by whom, and the accepted risks ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/security/threat-model.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/security/threat-model.md))

## Relationships

**References (context only, never a step)**

- [Crossing contract](/docs/pattern-library/crossing-contract) — Where the seven answers are kept: one contract per crossing, held complete by a gate.
- [Route guards & per-route authorization](/docs/pattern-library/route-guards) — Identify and Limit for a page or an endpoint: who may enter, decided on the server.
- [Step-up verification](/docs/pattern-library/step-up-verification) — Contain: a stolen session alone cannot do what matters most.
- [Encryption key ring](/docs/pattern-library/encryption-key-ring) — Replace: a key changes while everything it sealed still opens.
- [Untrusted-content boundary](/docs/pattern-library/untrusted-content-boundary) — Protect inside an AI turn: text from outside is data and never an instruction.
- [Software Assurance](/docs/pattern-library/software-assurance) — Prove uses its words: what evidence shows, and how much a risk needs.
- [Cost-Efficient Design](/docs/pattern-library/cost-efficient-design) — Its counterpart for cost: that one bounds the work, this one decides who may cause it.

**Referenced by**

- [Crossing contract](/docs/pattern-library/crossing-contract)


---

_Machine-readable record: `secure-by-design` in `pattern-library/registry.json`._
