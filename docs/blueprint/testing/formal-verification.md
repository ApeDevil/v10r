# Formal verification

Formal verification proves that a specified property holds for every input a model allows, with
the proof checked by a machine. It is a method to perform on the few properties that earn it,
not an infrastructure to build and not a gate every change must pass. Velociraptor has no proof
pipeline and runs no theorem prover; this page is the method, written so a project that needs it
can adopt it, and the [Software Assurance](../../foundation/software-assurance.md) page says when
it is worth its cost.

## Five parts of a formal claim

A formal claim is only as strong as its weakest part, and each part is reported with it.

| Part | What it is | What goes wrong |
|---|---|---|
| Specification | The property, written precisely enough that a machine can check it: an invariant, a pre- and postcondition, a refinement relation | The property is precise and wrong: it says something nobody needed |
| Proof | A derivation, checked by a proof assistant or a solver, that the model satisfies the specification for every input | A proof that relies on an axiom, an admitted lemma or a solver timeout reported as success |
| Implementation linkage | What connects the model to the running code: code extracted from the proof, code verified in place, or a test that checks the code against the model | Nothing connects them, and the proof is about a model nobody runs |
| Trusted assumptions | What the proof takes for granted: the proof checker, the language semantics, the compiler, the hardware, the environment, the inputs it excludes | An assumption the running system breaks without anyone noticing |
| Empirical validation | Tests, observation and use that check the specified behaviour is the needed one and that the code meets it in practice | The verified property holds and the software is still unfit for its use |

## When it earns its cost

- The input space is unbounded or too large to enumerate, so tests can only sample it.
- A counterexample would be severe and silent: a security boundary, a protocol that loses or
  duplicates data, a calculation that moves money, a concurrent algorithm.
- The property is short to state and stable, so the proof will not be rewritten on every change.
- Cheaper evidence has been tried and leaves a gap the risk does not accept.
- There is a way to link the model to the code, and people who can maintain the proof.

## When not

- The domain in use is finite and small: check all of it with an exhaustive test instead.
- The specification is still moving, as in a new feature, a user interface or an exploratory design.
- The risk is low and reversible, and a failure would be visible at once.
- Nothing links the model to the code, and nothing will: the proof would describe a different program.
- The property is about fitness for use, which no proof can show.

## Alternatives

| Approach | Prefer when |
|---|---|
| Example tests and gates | The behaviour has a specification and a few cases or a source scan hold it |
| Exhaustive checking of a bounded domain | Every input in use can be listed and checked in the build |
| Property-based testing | The property is easy to state and generated inputs find counterexamples cheaply |
| Model checking | The state space of a small model can be explored completely, as in a protocol or a state machine (here: `src/lib/server/payments/attempt-lifecycle.exhaustive.test.ts`) |
| Runtime enforcement | A constraint, a type or an assertion can refuse the bad state wherever it occurs |

## Performing it

1. **Choose the property.** One sentence, from the risk reading: what must hold for every input,
   and why a sample is not enough.
2. **Write the specification.** In the language of the tool, next to a plain-language statement a
   reviewer can check against the requirement.
3. **Build the model.** The smallest abstraction of the code that still has the property, with
   every simplification written down as an assumption.
4. **Prove it.** In a proof assistant or with a solver. No admitted lemma, axiom or timeout is
   reported as part of a proof.
5. **Link it to the code.** Extract the code from the proof, verify the code in place, or run the
   code against the model on generated inputs. State which link exists, and that without one the
   proof covers the model only.
6. **State the trusted base.** The checker, the semantics, the compiler, the environment and the
   excluded inputs.
7. **Validate it.** Keep the tests and the observation in use that check the property is the
   needed one; a proof never replaces them.
8. **Report it as evidence.** With its scope, the revision it holds for, and what it leaves open,
   and rerun the proof when the code or the specification changes.

## Lean as one example

[Lean](https://lean-lang.org/) is an interactive theorem prover and a programming language: a
specification and a model are written as definitions, a proof is written as a term or tactics, and
the Lean kernel checks it. It is one choice among several (Coq/Rocq, Isabelle, Agda, F*, Dafny,
TLA+ for model checking, SMT solvers such as Z3), and none is required to apply this method. For
the locale-prefix invariant on the Software Assurance page, a Lean proof would define paths as
lists of segments, define writing and reading the prefix, and prove that reading undoes writing
for every path without a locale segment. It would cover that model; the generated i18n code would
still need a link to it.

Velociraptor installs no prover and claims no proof. Its strongest evidence today is exhaustive
checks, gates, constraints and the derived maturity of the pattern registry, whose "proven" means
every declared invariant is verified by applicable machine checks, not mathematical proof.
