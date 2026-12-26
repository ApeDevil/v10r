---
description: "How an existing codebase is made self-expressive in bounded steps that each preserve its behaviour."
---

# Self-Expressive Refactoring

How an existing codebase, legacy or simply grown without the discipline, is turned into a
self-expressive one: in bounded increments, each preserving behaviour, each leaving the next one
cheaper. Registry record: `self-expressive-refactoring` (a workflow: performed against an existing
project, nothing builds on it).

This page owns one thing: the **transformation sequence** and how to run one increment of it.
Everything the sequence applies has an owner already, and this page links to it instead of
restating it:

| Knowledge | Owner |
|---|---|
| What a self-expressive codebase is, the facets and their gates | [self-expressive-project.md](./self-expressive-project.md) |
| The continuous care every change passes through once the codebase is healthy (Discover, Extend, Consolidate, Prune, Verify) | [Cultivation](./self-expressive-project.md#cultivation) |
| The comment rule, its exceptions and the pruning pass | [Comment discipline](./self-expressive-project.md#comment-discipline), [comment-free-codebase-adoption.md](./comment-free-codebase-adoption.md) |
| The vocabulary: one concept, one name | [naming.md](../naming.md) |
| Where code lives and which edges may exist | [codebase-organization.md](../codebase-organization.md) |
| What a check is evidence of, and how much evidence a change needs | [software-assurance.md](./software-assurance.md) |
| What run-time work a change may add | [cost-efficient-design.md](./cost-efficient-design.md) |

Cultivation keeps a healthy codebase healthy, one change at a time. This sequence is what comes
before it in a codebase that is not healthy yet, and it ends by handing over to Cultivation. It is
not a second taxonomy: stages that share a name with a Cultivation stage are the same act, applied
to one area of an existing codebase instead of to one new change.

## When it applies

It pays where a codebase will keep being read and changed, by agents or by people who were not
there when it was written, and where meaning is currently carried by narration, convention or
memory rather than by names, structure, declarations and tests.

| Avoid when | Instead |
|---|---|
| The code is about to be retired or replaced | Leave it; spend the effort on its replacement |
| Nobody can say what the code is meant to do, and no test or record says it either | Establish intent first (stage 1); until then, only characterization tests are safe |
| A behaviour change, a new feature or a bug fix is the actual goal | Do that as its own change; refactor before or after it, never inside it |
| Generated or vendored code | Change its generator or its upstream |
| A big-bang rewrite is being proposed under this name | Not this process: there is no rewrite step, only increments |

## Entry conditions

An increment starts only when all four hold for the area it touches.

1. **A baseline.** The area's current state is measured the way its claims will be: the tests and
   gates that pass now, the counts any claim will cite (by parser, never by regex), and the
   revision they were taken at.
2. **Behaviour that a check can hold.** The behaviour the increment must keep is covered by a
   test, a gate or a compiler comparison. Where it is not, the first increment writes
   characterization tests that pin what the code does today, defects included, and changes nothing
   else.
3. **Known boundaries.** Protected paths, paths that need separate authorization, generated,
   vendored and checksum-pinned files, migration sources and files another change is editing are
   listed with their reason, before the work starts.
4. **Reliable intent where meaning changes.** Any increment that renames, moves or reshapes a
   concept has a source for what the concept means: the vocabulary, a schema, a domain document,
   an issue, a person who owns it. Where there is none, stage 1 records the question and the
   increment waits for its answer.

## Known behaviour and intended behaviour

Refactoring preserves what the code **does**. It never decides what the code **should** do.

| You found | It is | Do |
|---|---|---|
| Behaviour a test, a gate or the compiler shows | known implemented behaviour | keep it exactly |
| Behaviour the code shows but nothing checks | implemented behaviour, unverified | characterize it with a test first, then keep it |
| A requirement in an issue, document or schema | intended behaviour | check the code against it; a mismatch is a finding |
| A comment, a name or a doc that disagrees with the code | a contradiction, intent unknown | report it to its owner; never delete either side to make them agree |
| Something that looks like a defect | a candidate defect | report it as its own goal; the refactor keeps the current behaviour |

A public interface, an API response, a persisted format, a stored identifier, an error message a
client reads, a URL: these keep their semantics. Changing one is a behaviour change with its own
review, even when the new shape reads better.

## The seven stages

The stages are an order of dependency, not phases of a project. A single increment usually
performs two or three of them on one concept; the whole sequence is run again on the next area.
Each stage names what it applies and when it is done.

| # | Stage | What it does | Applies | Done for the increment when |
|---|---|---|---|---|
| 1 | **Discover** | Read the existing architecture and intent: the hubs, the vocabulary, the gates, the domain documents, the hotspots, the owners of each fact the area touches | Cultivation stage Discover; hub navigation; a compiler query for references | every concept the increment touches has a known owner, or its absence and the open question are written down |
| 2 | **Name** | Establish the canonical ontology and vocabulary: one name per concept, no name for two concepts, spoken-for words avoided | [naming.md](../naming.md) and its gate | each touched concept has one canonical name recorded in the vocabulary, and the retired names are listed there |
| 3 | **Express** | Make the structure carry the meaning: directories and modules named for one responsibility, types for the shape of a fact, functions for the behaviour they return, variables for the data they hold | [codebase-organization.md](../codebase-organization.md); the architecture gate | a reader finds the owner by its name and path alone; every renamed symbol is renamed everywhere, without aliases |
| 4 | **Encode** | Move domain knowledge and rules into declarations, constraints and tests: a constant into its owner, a rule into a schema constraint or a gate, a mirror under a drift test | [Where knowledge lives](./self-expressive-project.md#where-knowledge-lives); one source of truth | each fact has one owner and every other use reads it or is bound to it by a test |
| 5 | **Prune** | Remove what no longer earns its place: narrating comments, duplicated facts, dead code, obsolete abstractions, stale allowances | Cultivation stages Consolidate and Prune; [comment-free-codebase-adoption.md](./comment-free-codebase-adoption.md) | the removed thing had no other reader, its knowledge is held by a nearer owner, and the behaviour check passes |
| 6 | **Verify** | Show behaviour preserved and discoverability improved, with evidence proportionate to the risk | Cultivation stage Verify; [software-assurance.md](./software-assurance.md) | the gates pass, the behaviour check passes, and the claim says exactly what was measured |
| 7 | **Cultivate** | Make the gain permanent: a rule that held becomes a gate or a written review question, and new work enters through Cultivation | [Cultivation](./self-expressive-project.md#cultivation), [Health](./self-expressive-project.md#health) | the next change in the area is held to the new state by a gate or by review, not by memory |

Stages 2 to 5 depend on stage 1, and stage 3 depends on stage 2: a concept is named before it is
moved, and it is understood before it is named. Stage 5 comes after 3 and 4 because a comment can
only go once a name, a type or a test holds what it said. Stage 6 closes every increment, not the
programme. Stage 7 is the exit.

## One increment

### Choosing it

Pick the smallest change that makes one concept more expressive and is complete on its own.

- **One concept, one owner.** A repeated literal and its owning constant, one module's narration,
  one misnamed type and its references. Not "the auth layer".
- **Where friction is real.** Files that change often, concepts with two names, facts with two
  copies, comments that explain a number. A hotspot review is a reading list, not a ranking to
  work down.
- **Inside the boundaries.** An increment that would touch a protected path stops at the boundary
  and records what lies beyond it, or waits for its own authorization.
- **No new abstraction before a second use**, no new module to hold one constant, no helper that
  only renames a call.

### Ordering increments

Dependencies decide the order, not convenience:

1. Characterization before any change to behaviour that nothing checks.
2. Vocabulary before renames; renames before moves; moves before consolidation.
3. A shared owner before its consumers are pointed at it.
4. Pruning last in each area, once the knowledge it held has an owner.
5. A gate for the new rule after the area complies, so the gate starts green and fails only on a
   new violation.

### Acceptance per increment

An increment is accepted when each of these is true and shown:

| Check | Shown by |
|---|---|
| Semantic ownership: each fact it touches has one owner, and the owner is the one the vocabulary and the architecture name | the diff; a reference query for each moved or renamed symbol |
| References complete: no caller, test, document, string contract or configuration still uses an old name | a compiler rename without aliases, then a word sweep of what the compiler cannot see (docs, string data, test titles) |
| Knowledge retained: every removed comment or file held nothing that is now lost | the comment exceptions table; in doubt, the comment stays |
| Behaviour preserved | for comment-only edits, an identical syntax tree with comments stripped (compiled output hides type edits); for any other edit, the tests that cover it, a focused test binding the consumers of a moved rule, and one deliberate mutation that the test catches |
| Public semantics unchanged | interface, response, stored format and identifier unchanged, or a separate goal for the change |
| Gates and budgets pass | the repository's full verification run, reported as it came out |
| Findings separate | contradictions and candidate defects listed, not fixed |

### Stopping and rolling back

Stop the increment, and revert it whole, when:

- a test that is not part of the change fails and the cause is not understood;
- the behaviour check differs and the difference is not a deliberate, reviewed rename;
- the change reaches a protected path, a generated file or a file another change is editing;
- the concept's intent turns out to be unknown or disputed;
- the increment has grown past one concept, or past what one review can read.

One increment is one revertible change. Rolling back is reverting it; nothing else depends on it
until it is accepted.

## Before and after, from this repository

Each example is a change that landed on `main`, with what it shows about the process.

**Encode: a second copy of a rule becomes a read of its owner** (#152, PR 154). The analytics
cleanup job computed its paired-session window as `2 * 60 * 60 * 1000` with a `// 2h` note. It
was the same rule as the pairing domain's `PAIRED_SESSION_TTL_MS`, and nothing said so.

```ts
// before
const pairedSessionCutoff = new Date(Date.now() - 2 * 60 * 60 * 1000); // 2h

// after: src/lib/server/jobs/analytics-cleanup.ts
import { PAIRED_SESSION_TTL_MS } from '#lib/server/pairing/index.ts';
const EXPIRED_PAIRING_CODE_GRACE_MS = 60 * 60 * 1000;
const pairedSessionCutoff = new Date(Date.now() - PAIRED_SESSION_TTL_MS);
```

The values are the same; a focused test places one session inside and one outside the window and
binds the sweep to the domain's own `hasActivePairedSession`; shifting the cutoff by five minutes
fails it. A third copy of the same number under a protected path was left alone and recorded.

**Express: a unit note becomes a name** (#190, PR 194). In
`src/lib/ced/reference-architecture-cost.ts`, `const GB = 1e6; // KB in a GB` became
`const KB_PER_GB = 1e6;`. The note had no other job; the name now carries it at every use.

**Encode: a side map becomes a field of its record** (#115, PR 160). The Ontology's graph read
its compact node names from a separate `DAG_SHORT_LABELS` map, a second place to edit for every
deep record. The name moved onto the record as `short_title` in `pattern-library/registry.json`,
the schema requires it on deep records, and the map was retired in the vocabulary.

**Prune: history out, the constraint kept** (#191, PR 212). In the protected database, auth and
security code, 128 comment units were removed and 105 trimmed: stage, slice and issue provenance
was cut, and incident narratives were rewritten as the present-tense rationale they protect.
`supplements.sql` was excluded, because comments inside its PL/pgSQL bodies are stored function
source that a migration applies. Compiled output was identical for 102 of 102 changed files.

**Express, with the compiler and a sweep** (#80, #118). The compiler cannot see 22 of the 36
occurrences of `CRAWLABLE_QUERY`: contract strings, the documentation table they are tested
against, and page copy. A compiler-only rename would have left them stale, and no gate would have
failed. The rename discipline that came out of
it: rename without aliases, sweep the words that remain, then run the gates.

**Discover: retain is a valid result** (#119). The hotspot review read `src/hooks.server.ts` as
a composition root doing its job, already guarded by an order gate, and kept it whole; it found
duplicated turn mechanics in the chat orchestrator and proposed one helper as its own goal, not
as part of the review. A review that changes nothing is a finished increment.

**Cultivate: the gates test themselves** (#112, PR 124). Planted violations now prove that the
naming and architecture gate matchers fail on what they name, so the rules the earlier stages
established cannot silently stop being held.

## Evidence and its limits

| Measured here | Not measured |
|---|---|
| Comment units and lines by parser, before and after each pruning pass (#131, #190, #191) | Comprehension, review time or onboarding time |
| Compiled output identical for every changed file of each comment-only pass | Tokens an agent reads or saves |
| Tests, gates and build ratchets passing on each increment | That a different codebase gains as much |
| Mutation checks that the binding tests fail when the rule moves (#152) | Defect rates before and after |
| Rename reach of the compiler against all text (#80, #118) | Any efficiency claim for AI agents |

The evidence comes from one repository that was written under most of these rules already, by
one developer and agents, in TypeScript and Svelte. It shows the process can run increment by
increment without behaviour changes and that its checks catch what they claim to. It does not show
that it pays off in a codebase that is larger, older, multi-team or untested. The registry derives
the record's maturity from executed evidence; a check holds an increment's result, not that the
sequence was followed, so most invariants read as unverified, and that is the honest reading.

## In a different stack

Copy the order and the checks, not the tooling.

| Here | The equivalent to look for |
|---|---|
| `naming.md` with a gate that reads its retired terms | any single vocabulary file the build or a test reads |
| `architecture.gate.test.ts` | an import-rule linter or architecture test (dependency-cruiser, ArchUnit, import-linter, a module boundary check) |
| `ts.createPrinter({ removeComments: true })` over the parsed file, the Svelte compiler | the language's parser, to compare the tree with comments stripped, types included |
| The TypeScript language service for references and renames | the language server for that stack (rename without aliasing, find references) |
| PGlite-backed tests in the `db` lane | whatever runs the real query engine in tests, so characterization covers queries |
| `bun run validate` | the one command that runs every check the repository trusts |

In a codebase with no tests, the first increments are characterization tests on the area to be
refactored, and nothing else. In a codebase with no vocabulary, the first document is the
vocabulary for the area, written from its schema and its users' words. In a codebase with no
hubs, the first owner of decisions is one hub per directory that is read. Each of those is an
increment in its own right.

## Adoption steps

1. **Point once.** The agent instructions file names this sequence and the comment rule in one
   line each; no second copy of the tables.
2. **Measure the baseline** of the first area, and list the boundaries and exclusions.
3. **Discover and record open questions**, one area at a time, before naming anything.
4. **Run increments** in the dependency order above, each accepted on its own, each one
   reviewable change.
5. **Report each increment** as removed, renamed, moved, retained and excluded, with the
   verification that was run and what it does not show.
6. **Close the area** when its health signals are held by gates or by review questions, then hand
   it to Cultivation.

No new tool is required, no metric is a target and no rename quota exists. A tool, a gate or a
count is added only where a measurement shows it separates what the rule forbids from what it
keeps.

## Counterexamples

| Looks like this process, is not | Why it fails |
|---|---|
| A rewrite of a module "to make it self-expressive" | No increment can be reviewed or reverted alone, and behaviour preservation cannot be shown |
| Renaming while fixing a bug | The behaviour check can no longer tell the rename from the fix |
| A rename that leaves an alias for the old name | Two names for one concept, which is what the process removes |
| Deleting a comment that disagrees with the code | The disagreement was the only sign of a defect or of an intent nobody wrote down |
| A target for renames, removed comments or files per week | Optimizes the count; an essential comment or a good name is changed to meet it |
| An abstraction introduced to remove duplication of two lines | A new concept to name and own, for no second use |

## What is general, what is Velociraptor's own

General: the seven stages and their dependency order, entry conditions, the split between known and
intended behaviour, one concept per increment, acceptance per increment, stop and rollback,
reporting what was measured and nothing more, the hand-over to continuous cultivation.

Velociraptor's own: the doctrine pages and gates named above, the TypeScript and Svelte behaviour
checks, the protected-path list, the area split of the pruning passes, and the examples.

## Readiness for another project

Ready to be emulated as a procedure: an agent can perform it against another repository from this
page, the doctrine it links and that repository's own checks. Not yet shown: an adoption outside
Velociraptor. The first one is reported back through
[Evolving a record from applied evidence](../../pattern-library/README.md#evolving-a-record-from-applied-evidence),
not by editing this page from expectation.
