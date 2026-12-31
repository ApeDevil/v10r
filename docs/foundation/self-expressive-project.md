---
description: "Names, structure, schemas and constraints explain the system, so source code needs no comments by default."
---

# Self-Expressive Project

The codebase and the database explain the system themselves — names, structure, schemas, relationships, constraints — so source code needs no comments by default and documentation explains the why. A developer who reads the project understands how the product works and how its concepts relate without being told.

> **Code expresses behavior. Structure expresses architecture. Schema expresses the domain.
> Constraints express the rules. Documentation explains the why.**

---

## Why this is a foundation principle

Velociraptor is a pattern library: an AI agent reads it and adapts what it finds to a new
project. An emulator cannot ask the author what a name meant or why a table has that shape. It
has only the artifact. So the artifact has to carry the meaning:

- **Prose drifts; structure with a gate cannot.** A paragraph that describes the architecture
  is true on the day it is written. A test that fails when a domain imports a framework is true
  every day. Where a rule can be executable, it is (see [Executable form](#executable-form)).
- **Emulation needs the *why* beside the *what*.** The code shows what is done; the doc, the
  test or the constraint says why it is done that way and what breaks if it isn't. An adapter
  who sees only the what copies the shape and loses the reason. A comment carries the why only
  where none of those can.
- **Two sources of truth is one too many.** A fact recorded twice is a fact that will
  disagree with itself. One owner, referenced everywhere else — for constants, for schemas,
  for docs hubs, for the vocabulary.

## Five facets

| Facet | What it means | Where v10r enforces it |
|---|---|---|
| **Self-expressive code** | Functions, types and modules communicate their purpose without explanatory comments. A name says what a thing is; one concept has one name. | [naming.md](../naming.md) is the vocabulary; `src/lib/naming.gate.test.ts` fails on a retired term, a second declaration of an existing name, a shouted acronym, a file named for a bucket |
| **System-reflective architecture** | The codebase structure mirrors the product and domain architecture. Reading `src/lib/server/` reads the product's domains; reading a route reads a thin adapter around one of them. | [codebase-organization.md](../codebase-organization.md) is the map; `src/lib/architecture.gate.test.ts` holds the four invariants as a ratchet — a new violation fails, and so does a stale allowance |
| **Self-expressive data model** | Tables, columns, relationships and constraints communicate their meaning directly; the database structure mirrors the domain model. A rule that can be a `CHECK`, a foreign key or an enum is not a comment. | `src/lib/server/db/schema/` is pushed as written (no migration files to read around); `src/lib/server/db/schema-filter.gate.test.ts` asserts every declared `pgSchema()` is pushed; `src/lib/types/db-enums.drift.test.ts` binds the one client-side enum mirror to the schema, order included |
| **Comment-free by default** | Source code carries no comments. Names, structure, types, schemas, constraints, tests and documentation carry the meaning; a comment is an exception, written only when it is indispensable. | Review, by the criteria in [Comment discipline](#comment-discipline); no gate can tell an indispensable comment from narration. Counted on 2026-12-11: 10,384 comments (30,159 lines) in 1,775 of 2,289 first-party `.ts`/`.js` files under `src/` |
| **One source of truth** | A fact or rule has one authoritative owner; everything else references it. | `src/lib/server/docs/doc-filter.ts` (which docs are public — read by the routes *and* the ingester), `src/lib/docs/sections.ts` (`DOCS_SECTIONS` — the tab row of Patterns *and* the nav), `src/lib/server/retention/schedule.ts` (fifteen retention rules; seven jobs and the public privacy page read it, and `schedule.gate.test.ts` fails a job that hard-codes a window) |

## Executable form

The principle is testable. Each gate below fails on a new violation *and* on a stale
allowance, so the exemption lists only ever shrink — an allowance is an argument for keeping
something, not a place to hide it.

| Gate | Fails when |
|---|---|
| `src/lib/architecture.gate.test.ts` | a domain imports a framework; a `Date` crosses an adapter unserialized; `redirect`/`error`/`fail` leaves an adapter; a domain reaches sideways into another instead of down through a barrel |
| `src/lib/naming.gate.test.ts` | a retired term returns (the list is read from `docs/naming.md`, and an exemption a file no longer needs fails); an acronym is shouted inside a mixed-case name; an i18n key has no namespace; a name is declared twice; a file is named for a bucket (`utils.ts`, `helpers.ts`, `service.ts`, …) |
| `src/lib/server/db/schema-filter.gate.test.ts` | `drizzle.config.ts` lists a different set of schemas than the code declares — the one omission `db:push` would silently ignore |
| `src/lib/types/db-enums.drift.test.ts` | the client mirror of a `pgEnum` differs from the schema in members or order |
| `src/lib/server/retention/schedule.gate.test.ts` | a sweep job carries its own retention window instead of reading the schedule |

The gate is the authority. A doc that says "domains are framework-free" is a claim; the test
is the fact.

## Applying it to a change

Before the edit, one question per kind of change:

| You are adding… | Ask | Owner |
|---|---|---|
| a name | Does this concept already have one? Is this word already spoken for? | [naming.md](../naming.md) — read it, then add to it |
| a file | Which responsibility owns it, and which layer? | [codebase-organization.md](../codebase-organization.md) → *Where does a new file go?* |
| a table or column | Can the rule be a constraint, a foreign key, an enum — instead of a comment or a runtime check? | [blueprint/data/README.md](../blueprint/data/README.md) |
| a rule or constant | Who owns it? Does a domain policy file already? | `server/[domain]/config.ts`, never a shared constants module |
| a comment | Have a better name, a type, a schema, a constraint, a test or the owning doc failed to carry it? Is it one of the exceptions? | [Comment discipline](#comment-discipline); if not, write no comment |
| a doc | Is this the owner of the fact, or a summary of another owner? | Reference the owner; hubs route, they do not summarize |
| work at run time — a page, an endpoint, a metered call, a retry, a log line | How does its cost grow with demand, and which declared limit with a gate bounds it? | [cost-efficient-design.md](./cost-efficient-design.md) — the same principle applied to economic behavior |

## Anti-patterns

| Anti-pattern | Why it fails the principle | Instead |
|---|---|---|
| A bucket file — `utils.ts`, `helpers.ts`, `shared.ts`, `core.ts` | The name says nothing about the responsibility; everything unrelated ends up inside | Name the file for what it owns |
| A comment that narrates, repeats or remembers | It restates what the code says, or records a history the code no longer has; two statements of one thing drift apart | Rename, restructure, constrain or test; put a decision in its doc; otherwise delete it |
| A god-config module | A hundred constants with no owner; every domain reaches into it and the import graph becomes one knot | Policy belongs to its domain |
| A mirror without a drift test | The copy is right on the day it is made | Bind it, or derive it |
| A doc that summarizes another doc | A second source of truth, one refactor behind the first | Link to the owner |
| A canonical name reused for a second concept | A reader who learned the word once now guesses wrong half the time | One name, one concept — pick a new word |
| A rule enforced by convention alone | Convention is prose; it drifts like prose | Make it a gate where it can be one |

## Comment discipline

Source code is comment-free by default. The owner of each kind of knowledge is named in
[Where knowledge lives](#where-knowledge-lives); a comment owns none of them. Before writing one,
exhaust the alternatives in this order: a canonical name, a smaller function or a clearer
structure, a type, a schema or constraint, a test or gate, and the doc that owns the decision.
Only what survives all of them may stay as a comment.

| Never | Why it fails |
|---|---|
| What or how narration: a comment that says what the next lines do | The code already says it; the copy drifts from it |
| Redundant rationale: a why that a name, a type, a test or the owning doc already holds | A second source of truth for one decision |
| Obsolete notes: history, phase, slice or issue provenance, "moved", "added for", "used to", speculation and to-do markers | It describes a codebase that no longer exists, and an emulator cannot tell it is stale |
| Commented-out code | Version control keeps it; in the file it is code nobody runs or checks |

| Essential exception | Kept when |
|---|---|
| A directive a tool reads (`@ts-expect-error`, `biome-ignore`, `svelte-ignore`, `/// <reference>`, an environment pragma) | the tool needs it; its reason follows the colon in one clause |
| A license or legal notice | it is required |
| Public interface metadata a consumer reads (JSDoc on an exported API that editors, MCP or generated docs show) | the consumer has no other source for it |
| An essential local external constraint: a platform, protocol or vendor behaviour the code depends on and cannot express or test cheaply | deleting it would lose information or correctness, and no doc owns it nearer than the line |

An exception is small, local and current. A count is not a target: an indispensable comment is
kept, and a narrating one goes whatever the total.

No gate holds this rule, because what decides it is meaning. Biome has no rule for it (its one
comment rule, `noCommentText`, reads JSX text), and a pattern match is either empty or noisy here,
measured on 2026-12-11 over the first-party `.ts`/`.js` files under `src/`: to-do markers
(`TODO`, `FIXME`, `XXX`, `HACK`) occur zero times, so a gate for them would guard nothing; a
commented-out-code match found 5 candidates and none was code; a history-note match (dates,
phase, slice, stage and issue numbers) found 113 lines that mix obsolete provenance with protocol
versions and dated vendor evidence. The rule is held by review instead: the author applies the
order above while writing, and reviews the diff against these tables before handing it off.

## The Code Garden

> **Human intention guides growth. AI agents cultivate the implementation. Executable verification preserves integrity.**

A self-expressive codebase is not built once; it grows. Directories, files, modules, types,
functions and variables are held together by one ontology of names and relationships, and every
change either keeps that ontology coherent or erodes it. The *Code Garden* is the principle seen
over time: the facets above say what a healthy codebase looks like, the sections below say how it
stays that way while people and agents keep adding to it. Its public face is the `/code-garden`
page, beside the Ontology (semantic coherence) and Cost-Efficient Design (resource efficiency);
this page stays the owner of the doctrine, and that page reads it.

## Structure: a tree to read, a graph to depend on

Each level answers a narrower question, and each should answer it by its name alone. The example
column follows one fact of this repository, the retention schedule, from the top down.

| Level | It should tell a reader | Example in this repository |
|---|---|---|
| Repository | which product this is and where its domains live | `src/lib/server/` |
| Domain | one responsibility, entered through its barrel | `src/lib/server/retention/index.ts` |
| Module | the one owner of one fact | `src/lib/server/retention/schedule.ts` |
| Type | the shape of the fact, held by the compiler | `RetentionRule` |
| Function | one behavior, named for what it returns | `retentionCutoff` |
| Variable | the data itself, declared once | `retentionSchedule` |

The levels form a tree; the dependencies do not. A reader also needs to know who leans on what,
and the architecture gate decides which edges may exist: adapters call a domain through its
barrel, domains call down and never across.

| From | To | Why the edge exists |
|---|---|---|
| `src/routes/[[locale=locale]]/(public)/privacy/+page.server.ts` | `src/lib/server/retention/index.ts` | the public privacy page shows the same rules the jobs enforce |
| `src/lib/server/jobs/analytics-cleanup.ts` | `src/lib/server/retention/index.ts` | a sweep reads its window; it never carries one |
| `src/lib/server/showcases/privacy/retention-copy.ts` | `src/lib/server/retention/index.ts` | reader-facing wording is keyed by the rule's stable id |
| `src/lib/server/retention/schedule.gate.test.ts` | `src/lib/server/jobs/` | the gate holds both ends: every rule names a job, no job hard-codes a window |

## Where knowledge lives

File types are a convention, not a law; what decides is the responsibility a piece of knowledge
has. A new agent should learn how the system works from the source alone, without narration that
someone has to keep in step and without an earlier agent's memory. Markdown says what was intended
and why.

| Kind | Carries | Usually lives in | Exception |
|---|---|---|---|
| Intention | goals, objectives, decisions, rationale, research, governance | Markdown: `docs/`, issues, `CLAUDE.md` | a decision the code can hold as a constraint moves into the code |
| Declaration | domain knowledge stated as data | structured definitions: `pattern-library/registry.json`, `src/lib/server/retention/schedule.ts`, `src/lib/server/db/schema/` | a definition only one function reads can stay inside that function |
| Implementation | behavior | source code and schemas | public documentation, pattern pages and user guidance are product content with their own purpose, not narration of the code |
| Evidence | expected behavior and enforced rules | tests, gates and contracts | a check too costly to automate stays a review question, written down as one |

Code is not correct because it exists. The requirement it serves is kept independently, in the
issue, the doc or the test, so the implementation can be checked against what was intended.

## Cultivation

Growth without care is how a codebase loses its shape: a second name for a concept, a copy of a
fact, an allowance nobody removes. Cultivation is the continuous work that keeps the ontology
coherent, and every change passes through it.

| Stage | What it does | Done when |
|---|---|---|
| Discover | read the hubs, the vocabulary and the gates before adding anything | the existing owner is found, or its absence is certain |
| Extend | grow the owner, under its canonical name | one owner holds the new fact and nothing restates it |
| Consolidate | merge two owners of one fact | the copy is deleted, or derived and bound by a drift test |
| Prune | remove what no longer earns its place: dead code, stale allowances, every comment that is not an exception in [Comment discipline](#comment-discipline) | the gates still pass and an allowance list is shorter |
| Verify | run the gates, and add one where a rule held by convention can be executed | `bun run validate` passes, and a new gate fails on the violation it names |

Cultivation is not an excuse for more: no abstraction before a second use, no registry beside an
existing one, no growth without a bound, no check that guards nothing.

A codebase that did not grow this way is brought here first, one behaviour-preserving increment
at a time, by Self-Expressive Refactoring; its last stage hands each area over to this cycle.

## Health

Health is read from evidence, not from a score. Each signal says what to look at and what holds
it here; where no gate exists, the signal is a review question, and it says so.

| Signal | What to look at | Held by |
|---|---|---|
| Naming coherence | one concept, one name; no retired term returns | `src/lib/naming.gate.test.ts` |
| Dependency boundaries | domains framework-free, entered through barrels, calling down and not across | `src/lib/architecture.gate.test.ts` |
| Duplication | one owner per fact; every mirror bound to its source | `src/lib/types/db-enums.drift.test.ts` |
| Invariant coverage | a rule that can be a constraint, a schema or a gate is one | `src/lib/server/db/schema-filter.gate.test.ts` |
| Single ownership of policy | a policy is read from its owner, never re-declared where it is used | `src/lib/server/retention/schedule.gate.test.ts` |
| Discoverability | every docs directory routes through a hub; a reader reaches the owner of a fact in a few hops | review |
| Meaningful tests | a test names the behavior it protects and fails for that reason alone | review |
| Comment discipline | each comment in a diff is an exception from [Comment discipline](#comment-discipline); none narrates, repeats or remembers | review |

A passing gate proves the rule it encodes, nothing more. No suite proves a program correct, and
no count of comments or Markdown files measures health: an exception that holds an external
constraint is worth keeping, and a doc that records a decision is the only place that decision
lives.

## Related

- [naming.md](../naming.md) — the vocabulary: canonical term per concept, retired terms, spoken-for metaphors
- [codebase-organization.md](../codebase-organization.md) — where code lives and the constraints behind non-obvious placements
- [principles.md](./principles.md) — the decision constraints that drive stack choices
- [comment-free-codebase-adoption.md](./comment-free-codebase-adoption.md) — carrying the comment discipline to another project: order, pruning, review, what the evidence here shows
- [self-expressive-refactoring.md](./self-expressive-refactoring.md) — transforming an existing codebase in bounded, behaviour-preserving increments until Cultivation can take over
- [cost-efficient-design.md](./cost-efficient-design.md) — cost as a quality: its claims are constraints with gates, like the facets above
- [blueprint/data/README.md](../blueprint/data/README.md) — the schema workflow the data-model facet rests on
