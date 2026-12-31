---
description: "How to know, with stated confidence, that software does what it should and is fit for its use."
---

# Software Assurance

Software Assurance is the discipline of knowing, with stated confidence, that software does what
it is specified to do and that what it does is fit for the use it is built for. It is not a
synonym for testing. Testing is one method; verification and validation are two different
questions; formal verification is a stronger and more expensive kind of answer to the first; and
evidence is what every answer leaves behind, with its scope, provenance, freshness and limits.
This page is the discipline as Velociraptor applies it, written to be carried to another project.

> **Say what is claimed. Choose the least costly evidence sufficient for the risk. State what the
> evidence does not cover.**

## Where it sits

| Discipline | What it owns | How this one uses it |
|---|---|---|
| [Testing strategy](../blueprint/testing/strategy.md) | The two test lanes, what earns a test and what does not, the gate rules | The method most verification evidence here comes from; assurance decides what it is evidence of |
| [Pattern evidence model](../../pattern-library/README.md) | Keyed invariants, declared evidence, the verification ledger, derived maturity | Evidence with a stated scope, freshness and health, per record |
| [Cost-Efficient Design](./cost-efficient-design.md) | The cost of an operation and the seven questions | Assurance has a cost over the whole lifecycle; the least costly sufficient evidence wins |
| [Self-Expressive Project](./self-expressive-project.md) | Constraints express the rules; gates hold them | A rule a gate holds is verified on every run; a rule only prose states is not |
| [Formal verification](../blueprint/testing/formal-verification.md) | The method of proving specified properties | The strongest rung of the evidence ladder, for the few properties that earn it |

## Five words

The canonical terms are in [naming.md](../naming.md); these are the ones the discipline speaks in.

| Term | Question it answers | Answered by | It does not show |
|---|---|---|---|
| testing | What did the software do on these inputs, in this environment? | Running it: unit, database, browser and evaluation runs | What it does on inputs nobody ran |
| verification | Did we build it right: does it conform to its specified requirements? | Tests, gates, type checks, constraints, reviews and proofs against the specification | That the specification is the right one |
| validation | Did we build the right thing: is it fit for its intended use? | Acceptance by the people who use it, observation in real use, evaluations against real tasks | That every specified detail holds |
| formal verification | Does a specified property hold for every input a model allows? | A mathematical proof, checked by a machine, of a property of a model | That the model is the running code, or that the property is the one that matters |
| evidence | What supports a claim, and how far? | A recorded result with its scope, provenance, freshness and limitations | Anything outside the scope it states |

## What no evidence proves alone

Testing serves both questions. A unit test that checks a function against its specification is
verification; a browser run of a showcase that a person watches to judge whether the page helps
is validation. The method is the same; the question is different, and so is what the result may
be used for.

Passing tests do not prove the implementation correct. They show that the cases that ran behaved
as expected, in the environment they ran in, at the revision they ran on. An input nobody ran, a
browser nobody used and a change made after the run are outside them.

A mathematical model does not prove the implementation correct either. A proof shows that a
property holds for every input of a model, under the assumptions the proof trusts. Whether the
running code behaves like the model is a separate claim, and so is whether the property is the
one users need. Neither a test suite nor a proof says the software is fit for real use; only
validation speaks to that.

So every claim names its kind, its scope and what it leaves open. A claim that cannot say what
supports it is a belief, and it is reported as unassessed, not as true.

## Evidence in Velociraptor

Each row is something this repository runs or records. The paths are checked by a test, so a row
that names a file that no longer exists fails the build.

| Evidence | Question | Held by | It covers | It leaves open |
|---|---|---|---|---|
| Type check | verification | `bun run check` | Every value matches its declared type in every module | Whether the types describe the right behaviour |
| Unit and database tests | verification | `vitest.config.ts` | Domain invariants, state transitions, fail-closed paths, SQL guarantees on PGlite | Inputs and interleavings that no case runs |
| Architecture and naming gates | verification | `src/lib/architecture.gate.test.ts` | Import boundaries, one declaration per name, retired terms, across the whole source tree | Meaning: a well-placed module can still be wrong |
| Database constraints | verification | `src/lib/server/db/schema` | Every row written satisfies its `check`, key and type constraints, on every write | Rules the constraint does not express |
| Build and performance ratchet | verification | `src/lib/server/perf/budgets.json` | The production build exists and stays under its byte ceilings | Behaviour at run time on real devices and networks |
| Pattern evidence ledger | verification | `pattern-library/evidence/derive-maturity.ts` | Each record's invariants, by applicable, fresh, scoped evidence | Invariants no record declares |
| Browser specs | both | `tests/browser` | Pages and interactions in headless Chromium, through the page's own surfaces | Other browsers, real devices, assistive technology in use |
| Crowd | verification | `bun run test:crowd` | The rules and counts of one feature while many scripted people act on it at once, in the answers and in the database | Rare interleavings, speed, the interface, features without gatherings |
| Click paths | verification | `bun run test:clicks` | Each main task of one feature within its click budget, on desktop, phone and by keyboard alone, every control named | Whether a person finds the way the script knows, or likes it |
| AI users | validation | `bun run scouts:send` | A hint only: where a language model with a goal and a browser got stuck, each finding replayed before it counts | What real people do and feel; icons, colours, layout and motion |
| AI answer evaluation | validation | `docs/blueprint/ai/evals.md` | Answers graded against a golden set of real questions, with a pass-rate floor | Questions outside the set, and live model drift |
| Production acceptance | validation | `docs/stack/ops/production-acceptance.md` | The owner's checks on the production domain after a deploy | Everything a person did not try |

The crowd, the click paths and the AI users run on demand on invented people, outside `validate`, and
so far on one feature. The AI users never replace trying it with real people.

One claim can sit on several rungs at once, and the words must not blur. For access to the
hosted and local MCP surfaces, *implemented*, *tested* offline (`bun run cost:access` on the
production build), *deployed* and *verified* with a real client are recorded apart per surface in
[access-guarantees.md](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/abuse/access-guarantees.md) (in the repository); a tested row there leaves
production volume, real providers and real clients open.

## Maturity is not proof

The pattern registry derives a maturity for every record: planned, implemented, demonstrated or
proven. Proven there means that every invariant the record declares is verified by applicable,
passing, fresh machine checks of that record. It is a statement about declared invariants and the
evidence that covers them, not a mathematical proof and not a claim of universal correctness.

A record with no invariants is never proven, however much passes, because an absence of claims is
not proof. A showcase or a measurement demonstrates behaviour under stated conditions and never
verifies an invariant. Evidence about code or a claim that changed since it ran is stale and counts
for nothing until it runs again. A principle is applied, not built, so it is demonstrated at most.

## Finite tests and a universal invariant

Take the locale prefix of a path. A page path written for one locale and read back must be the
same path: `/cost-efficiency` written for German is `/de/cost-efficiency`, and reading `/de/cost-efficiency` back gives `/cost-efficiency`. Three
examples are easy to write, and they pass.

The universal invariant says more: for every site path p without a locale prefix and every
locale l, reading back the path written for l gives p. Three examples check three points of an
unbounded set. They say nothing about a path that already starts with `/de`, about an empty path,
or about a path with a query string.

The invariant rests on assumptions, and they are part of the claim: paths are site-relative and
start with a slash; the locale set is English, German and Russian; the base locale has no prefix;
no page path begins with a locale's own segment. Change an assumption and the invariant may no
longer hold, however many examples pass.

A proof of the invariant would be a proof about a model: strings, prefixes and a locale set,
written down in a proof language. The running code is generated by the i18n library, handles
encoding, trailing slashes and query strings, and is not the model. Until something links the
two, by checking the code against the model or generating one from the other, the proof is
evidence about the model only. This gap is where most formal claims fail in practice.

| Evidence | It says | It leaves open |
|---|---|---|
| Three examples | The three paths round-trip | Every other path |
| Every page path the build emits, for every locale | Every path the site serves today round-trips: complete for the domain in use | Paths added later, until the check runs again |
| Generated inputs (property-based testing) | No counterexample in many thousands of generated paths | Inputs the generator cannot produce |
| A proof over a model | Every path of the model round-trips, under its assumptions | Whether the code is the model |

Here checking every page path the build emits is the least costly sufficient evidence. The
domain in use is finite, small and known at build time, so checking all of it is complete for
what is served and costs milliseconds. A proof earns its cost when the domain is unbounded or too large to enumerate, a
counterexample would be severe and hard to detect, and the property is stable enough that the
proof will not be rewritten on every change.

## Risk-Proportionate Assurance

Assurance costs time to build, time to run and time to maintain, and evidence that nobody needs
still has to be kept green. Risk-Proportionate Assurance chooses the least costly combination of
evidence sufficient for the risk of a change: more where a failure would be severe, likely,
widespread, silent or irreversible; less where it would be small, visible and easy to undo. It is
Cost-Efficient Design applied to evidence, and it adds to what a change must carry, never
subtracts from it.

> **Read the risk first. Add evidence until the residual risk is acceptable and stated. Never trade
> a mandatory check for a cheaper one.**

## Risk factors

| Factor | Question | Raises assurance when |
|---|---|---|
| Consequence | What is the worst outcome if this is wrong? | Data loss, a security or authorization breach, money spent or owed, harm to a person |
| Likelihood and exposure | How often will the faulty path run, and for whom? | It runs on every request, for every visitor, or for anyone on the internet |
| Uncertainty | How well is the behaviour understood? | New code, concurrency, an external service, a model's output, an unfamiliar library |
| Reversibility | Can the effect be undone after it happens? | Deletes, payments, sent messages, migrations, published content |
| Detectability | Would anyone notice the failure, and how soon? | It fails silently, or is noticed only by the person it harmed |
| Blast radius | How much else does it reach? | Shared code, the request pipeline, the schema, the build, every page |
| Cost of assurance | What does the evidence cost over the lifecycle? | Never raises it: a costly check must buy a reduction in risk worth its build, run and maintenance cost |

## Two changes

| Change | Risk reading | Sufficient evidence | Residual risk |
|---|---|---|---|
| A new label colour on one public page | Small consequence, visible at once, reverted with one commit, reaches one page | The type check, the build and the owner's look at the page | Poor contrast for some readers, seen at once and undone in one commit |
| An authorization rule for an admin action | Severe consequence, attacked by anyone, silent when wrong, reaches every protected route | The gates, a test for each role and the denial path, a fail-closed default, a reviewed threat model, and the owner's approval | A role no test names, denied by the default |
| A migration that rewrites stored rows | Data integrity, irreversible once old rows are gone | Database constraints, a test on a restored snapshot, a dry run with counts, a backup taken first | Rows the snapshot lacked, restored from the backup |
| A spending limit on a metered service | Money, invisible until the bill, exposed to crawlers | A limit outside the application, a resource-consumption contract with its gate, and a stated unknown where a price is missing | An unpublished price, stated as unknown and capped outside |

## Evidence ladder

Each rung adds to the ones below it; none replaces them.

| Rung | What it adds | Earns its cost when |
|---|---|---|
| Review and the type check | A second reader and a compiler that check every line | Always: it is the floor of every change |
| Example tests | Specified behaviour on chosen inputs, run on every validate | The behaviour has a specification worth keeping |
| Gates and constraints | A rule held across the whole tree or every written row | A rule must hold everywhere and regressions are likely |
| Property-based testing | Many generated inputs against a stated property | The input space is large and a property is easy to state |
| Exhaustive checking of a bounded domain | Every input of a finite domain, or every state of a small model (model checking) | The domain or the state space is small enough to enumerate |
| Mathematical proof | The property for every input of the model, checked by a machine | Unbounded domain, severe and silent failure, a stable property, and a way to link the model to the code |
| Validation in use | Whether it serves the people it is for | Always before calling it done, at the depth the consequence warrants |

## Decision guide

1. **Name the claim.** Write the property or the requirement in a sentence: what must hold, for
   which inputs, in which environments.
2. **Read the risk.** Go through the seven factors and note the ones that raise assurance.
3. **Keep every mandatory check.** The repository's gates, security controls and the owner's
   approvals are the floor; risk decides what to add, never what to skip.
4. **Choose the least costly sufficient evidence.** Climb the ladder only as far as the risk
   requires, and prefer a check that also guards future changes.
5. **State the assumptions and the scope.** What the evidence trusts, and what it does not cover.
6. **Record the residual risk.** What could still go wrong, how it would be noticed, and who
   accepted it.
7. **Reassess on change.** A new consequence, a wider exposure or a failure in use reopens the
   decision.

## Residual risk and reassessment

No combination of evidence removes all risk. What remains after the chosen evidence is residual
risk, and it is stated with the change: the assumptions the evidence trusts, the scope it does not
cover, how a failure would be detected and how it would be undone. A risk accepted silently is a
risk nobody accepted.

The decision is reassessed when its inputs change: the code moves into a shared path, the data
becomes personal, a feature starts to spend money, a failure is observed in use, or evidence goes
stale. Reassessment can add evidence; it can also retire a check whose risk has gone, through the
same review that added it.

## Not a bypass

Risk-proportionate does not mean optional. The repository's validate gate, its security controls,
protected paths and the owner's approval of irreversible steps are not traded for a risk score,
however low the risk looks. Prioritization decides where extra effort goes first; it never removes
a check that a rule requires, and it never turns an unknown into a low risk. When the risk cannot
be read, it is treated as high until it can.

## Adopting it elsewhere

1. List the evidence the project already produces and label each row verification, validation or
   both, with what it covers and what it leaves open.
2. Make evidence carry its scope: which claim, which environment, which revision. A result without
   a scope supports nothing.
3. Write the risk factors into the review of every change that touches data, money, access or
   something irreversible.
4. Adopt the ladder from the bottom: a type check, a few example tests and a gate before any
   heavier method.
5. Reach for property-based testing, model checking or proof only where the decision guide says
   the risk earns it, and record why.
