---
description: "How to carry the comment-free default into another project, prune an existing codebase and hold the rule in review."
---

# Adopting a Comment-Free Codebase

How to carry the comment-free default into another project: the rule an agent follows, how to prune
an existing codebase, how review holds the rule afterwards, and how essential knowledge is
protected. Recommendations only: nothing here changes another repository. The rule itself (the
alternatives in order, what never belongs, the essential exceptions) is owned by
[Comment discipline](./self-expressive-project.md#comment-discipline); this page owns the order and
the transfer, and points to the evidence instead of repeating it. Registry record:
`comment-free-codebase`.

## When it applies

It pays where an agent or a newcomer learns the system from the source alone and a stale comment
misleads them: a codebase that is read to be emulated, changed by several agents, or long-lived.
It needs owners for what a comment used to carry. A project without a vocabulary, a docs hub or a
test run that gates has nowhere to move knowledge to; put those in place first, or deleting a
comment deletes the only copy.

It does not apply to generated or vendored code (its generator or upstream owns it), to teaching
material whose purpose is narration (a tutorial listing, a kata), or to a throwaway spike.

## Before any code

1. **One owner for the rule.** One doctrine section with the two tables (never, essential
   exception) and the order of alternatives. Every other place links to it: the agent instructions
   file says "comment-free by default" in one line and names the section; no second copy of the
   tables.
2. **Somewhere for each kind of knowledge to live.** A vocabulary for names, typed declarations or
   a schema for domain facts, tests or gates for rules, documents with a hub for decisions and their
   why ([Where knowledge lives](./self-expressive-project.md#where-knowledge-lives)).
3. **A behaviour check for comment-only changes.** Parse each changed file before and after and compare
   the tree printed with comments stripped, types included (here: `ts.createPrinter({ removeComments: true })`,
   the Svelte compiler for components); compiled output hides type edits. Run the type check and linter
   too: a removed directive shows only there.
4. **A baseline by parser, not by regex.** Count comment ranges from the language's own parser.
   A regex counts `//` inside strings and regular expressions; the scanner here misread a regex
   such as `/\/desk\//` until it used parser context.

## Adoption order

| # | Step | Done when | Read here |
|---|---|---|---|
| 1 | **State the rule.** The agent instructions file carries the default and the pointer; the doctrine carries the tables | an agent asked to write a comment can name the exception it uses, or writes none | `CLAUDE.md` (Always-on rules); [Comment discipline](./self-expressive-project.md#comment-discipline) |
| 2 | **Measure the baseline.** Comment units, lines and files by parser; directives and to-do markers counted apart | the figures are dated and reproducible | the figures in the doctrine's facet table |
| 3 | **Exclude before pruning.** Generated and vendored files, files pinned by a checksum, paths that need separate authorization, files another change is editing | the exclusions are listed with their reason and count | the WP-02 report (link below) |
| 4 | **Prune by area, unit by unit.** Each comment is removed, trimmed, transferred to a name, type, test or doc, or retained; never a blanket strip, never a quota | every changed file passes the behaviour check; each area reports removed, trimmed and retained | [Cultivation](./self-expressive-project.md#cultivation), stage Prune |
| 5 | **Hold it in review.** Each comment in a diff is checked against the two tables before handoff | the rule is part of the review checklist the agent instructions point to | [Health](./self-expressive-project.md#health), signal Comment discipline |
| 6 | **Gate only what a gate can decide.** Directives with a stated reason, a to-do marker ban, a commented-out-code check: add one only where a measurement shows it separates violations from essentials | the gate fails on the violation it names and passes on every retained exception | the doctrine's paragraph on why no gate holds the rule here |

## Protecting essential knowledge

A comment is indispensable when deleting it loses information or correctness and no nearer owner
can hold it. In the pruning pass here, retained comments were directives, interface metadata that
editors and generated docs show, and external constraints of a platform, protocol, vendor,
security or cost boundary. Two examples as they stand in this repository:

- `src/lib/generative-ui/policy.ts` keeps `biome-ignore lint/suspicious/noControlCharactersInRegex:
  control characters are what is being stripped`: a directive, its reason in one clause.
- `src/lib/server/analytics/enrich.ts` keeps that Vercel emits `ZZ` for addresses it cannot place:
  a vendor behaviour the code depends on, with no test that could observe the platform.

Rules that kept knowledge safe:

- **In doubt, keep the why.** A rationale that may be the only copy stays until its owner is found.
- **Trim before deleting.** Cut history, issue numbers and to-dos from an essential comment and keep
  the constraint.
- **Comments a gate reads stay.** A test or script that matches on a comment's text makes it a
  contract; change both together or neither.
- **Contradictions are findings, not edits.** A comment that disagrees with the code, or with
  another file, is reported; deleting it hides the question.

## Counterexamples

| Looks comment-free, is not | Why it fails |
|---|---|
| Stripping every comment with a tool | Deletes directives, legal notices and external constraints with the narration; nothing checks what was lost |
| A removal target ("cut 30 %") | Optimizes the count; an essential comment is removed to meet it and a narrating one survives because the target was met |
| Moving narration into long names or a README per folder | The narration drifts in its new place; a name says what a thing is, not the story of its code |
| A regex gate on `//` | Matches strings and regular expressions, cannot tell a directive from a note, and blocks the exceptions the rule keeps |
| Calling the result faster or cheaper for agents | Unmeasured; say what was measured (counts) and leave the rest a hypothesis |

## Evidence from this repository

| Piece | Result | Source |
|---|---|---|
| WP-01 (#130) | The rule, the alternatives in order and the two tables in one doctrine section; the facet renamed "Comment-free by default"; no gate, with the measurement that showed why | [Comment discipline](./self-expressive-project.md#comment-discipline) |
| WP-02 (#131) | 2,250 eligible files judged unit by unit in nine areas: about 2,298 units removed, 610 trimmed, 12,349 retained, none transferred. Comment units in eligible files 15,027 → 12,771 (−15 %), comment lines 40,772 → 37,484 (−8 %). Compiled output identical in 976 of 977 changed files; the one difference was a formatter folding an array once its inner comment went | [WP-02 report](https://github.com/ApeDevil/v10r/issues/131#issuecomment-7616874644) |

Measured: the counts and the behaviour check. Not measured: comprehension, review time, tokens an
agent reads or saves. Removed share is a by-product of the judgement, not its aim; most comments
here were retained because they carried something. Four contradictions the pass found were reported
and left for their owners. Protected paths and the files of concurrent goals were excluded and stay
to be pruned under their own authorization.

## What is general, what is Velociraptor's own

General: the default, the order of alternatives, the two tables, pruning by area with a behaviour
check, review as the holder, exclusions before pruning, measured claims only.

Velociraptor's own: the doctrine's place in `docs/foundation/self-expressive-project.md`, the
scanner and its figures, TypeScript and Svelte as the languages checked, Biome as the linter that
has no rule for it, the protected-path list and the area split.

## Readiness for another project

Adopt it after steps "Before any code" hold there. Copy the order, not the tooling: write the
project's own doctrine section (or point to this one), measure its own baseline, list its own
exclusions and authorizations, and prune under its own review. A project whose instructions file
or protected paths need authorization adopts step 1 under that authorization first.
