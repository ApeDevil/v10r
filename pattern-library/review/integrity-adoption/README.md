# Can a stranger adopt the Integrity patterns?

Trials of 24 December 2026 for issue #433, with the method of [`../data-adoption`](../data-adoption/README.md). Library revision `fba82d4`.
No product surface reads this directory.

**Decision: yes for the six records tried, in a plain TypeScript project without v10r's framework, database or services. The rules on the cards hold;
what misleads is some of the code they point to.** Six fresh workers, given only a card and its links, each built a module that passes
every hidden check, deliberately inconsistent input included. With a one-page guide six others opened 18 library files instead of 32. Both rounds passed everything, so the
guides made adoption cheaper, not more correct. The other seven records were assessed, not tried.

## All 13 records

`reconciliation.json` holds every record with its earlier review and the files its cited code pulls in without naming them. Earlier adoption results were the
reviewer's own: 7 read-throughs and 6 self-checks. None was independent, so nothing was repeated.

| Record | Now |
|---|---|
| `provenance-record`, `versioned-document-session` | Tried. The issue asks for provenance and version checks |
| `derivation-key`, `durable-step-execution`, `reproducible-artifact-build`, `asset-rights-manifest` | Tried. Rules that break without an error, and code tied to v10r's database, scripts or folders |
| `source-of-truth-gate` | In part: comparing both ways, no pass on an empty scan and stale exemptions, inside the last two trials |
| `evidence-status-dimensions`, `resource-anchor-integrity` | Assessed. Next candidates: both run without services |
| `self-expressive-refactoring`, `formal-verification` | Assessed. Workflows: a trial needs a codebase to work on, and a prover |
| `software-assurance`, `risk-proportionate-assurance` | Assessed. Principles: nothing to build |

## Method

1. `needs.md`, `checks/` and `examples/` were committed before the first trial (`e871cba` on the branch). A blank project passes no check.
2. **Card only**: one new worker per record, a blank project (Node 22, TypeScript 6), and the kit and instructions of `../data-adoption`. Every read was logged.
3. The reports, compared with the code, became `guides/`, committed before the retry (`b01dd69`).
4. **Card and guide**: six new workers, same needs, same blank project. Their instructions also named `GUIDE.md`.
5. The final checks ran three times on each of the 12 modules, with the same result every time.

Synthetic data only; PostgreSQL inside the process (PGlite 0.6.4).

## Results

Card only → card and guide, one worker each. Lab values. Every reported gap is in `trials.json`.

| Record | Checks passed | Worked on try | Library files opened | KB read | Seconds | Tokens (thousand) |
|---|---|---|---|---|---|---|
| `provenance-record` | 16 → 16 of 16 | 2 → 1 | 9 → 4 | 38 → 14 | 214 → 164 | 133 → 115 |
| `versioned-document-session` | 15 → 15 of 15 | 1 → 1 | 5 → 2 | 48 → 12 | 216 → 203 | 126 → 119 |
| `derivation-key` | 12 → 12 of 12 | 1 → 1 | 5 → 2 | 17 → 2 | 84 → 69 | 106 → 97 |
| `durable-step-execution` | 15 → 15 of 15 | 1 → 1 | 4 → 4 | 44 → 44 | 228 → 199 | 123 → 116 |
| `reproducible-artifact-build` | 16 → 16 of 16 | 1 → 1 | 5 → 2 | 21 → 8 | 131 → 115 | 116 → 104 |
| `asset-rights-manifest` | 12 → 12 of 12 | 1 → 1 | 4 → 4 | 35 → 35 | 150 → 124 | 121 → 111 |

"KB read" leaves out the guide, about 2 KB. "Worked on try" is the worker's own statement. Setup: `@electric-sql/pglite` for the first, second and fourth,
`spdx-license-ids` by the workers' own choice for the last, nothing for the others. With one worker per cell, seconds and tokens show a direction, not a size.
`durable-step-execution` gained nothing: its guided worker read the same four files.

**Inconsistent input.** `provenance-record` had to refuse seven records with one contradiction each and one with several, such as a text that is not the hashed one, a person claiming what a model had
proposed, or an effect older than its cause. It had to name the wrong entry and no other, store nothing, and accept the corrected record afterwards.
The session, the artifacts and the asset folder have their own: stale versions, a page changed by hand, two records for one file.

**Do the checks notice a fault?** `plant-faults.mjs` puts 29 faults into the examples, one at a time. All are caught. That took two corrections, both in
`durable-step-execution`: see below.

## Hidden prerequisites

| Record | Not on the card |
|---|---|
| `provenance-record` | The trigger file `src/lib/server/db/supplements.sql`; that it allows deletion; how to keep an input as the model saw it; how to check a history from elsewhere |
| `versioned-document-session` | That two files are enough; that "mine or theirs" on the shown version has to be built; what to keep about saves without an answer |
| `derivation-key` | `src/lib/utils/canonical-json.ts` stands only in a note; name and version must stay apart when a caller supplies them |
| `durable-step-execution` | That no cited file both retries and has steps; `clock_timestamp()` inside a transaction; a time limit for database steps |
| `reproducible-artifact-build` | A check that can be taken over: one is a script tied to the library, the other a test; what a broken manifest means |
| `asset-rights-manifest` | That the test file, listed as evidence, is the check; that real license ids need the SPDX list |

## Proposed card changes for #445

| Record | Change |
|---|---|
| `provenance-record` | Code: add `src/lib/server/db/supplements.sql`, "refuses updates; deletion stays allowed for retention". Note: derive authorship in both directions, a false "ai" as well as a false "human"; keep input states in a table keyed by id and hash |
| `versioned-document-session` | Note: `document-autosave.ts` and `document-drafts.ts` are enough to start from; keep every text sent without an answer until a save is confirmed |
| `derivation-key` | Code: add `src/lib/utils/canonical-json.ts`. Note: keep name and version as separate elements when callers supply them; give the transform the same copy that was keyed |
| `durable-step-execution` | Note on `lockExecuting`: a fence on the status alone is safe only for runs that are never started again; with retries it must compare the attempt. Correct "`now()`": `clock_timestamp()` inside a transaction. Note: write the end of the run with the last receipt; limit database steps in time |
| `reproducible-artifact-build` | Code: add `src/lib/wasm/kernel-manifest.test.ts`. Correct the note on `build-derived.ts`: orphans among `*.md` in one folder. Note: walk the folders, never list files by hand; without a valid manifest nothing is proven |
| `asset-rights-manifest` | Code: add `src/lib/credits/registry.gate.test.ts`, "the folder comparison". Note: the pattern checks characters, not the SPDX list; `requiresAttribution` covers Creative Commons only |

## Findings about v10r itself, not changed here

They lie outside this directory. `bun pattern-library/review/integrity-adoption/reproduce-findings.ts` shows the first three.

| Where | Finding | Checked |
|---|---|---|
| `src/lib/state/document-autosave.ts`, `discardAndReload` | A reload that fails cancels the waiting save. The text stays, unsaved, until the next edit | Run |
| the same, `unanswered` | Keeps only the first and the last save without an answer. When one in between had landed, the user sees a conflict with their own text | Run |
| `src/lib/state/document-drafts.ts`, `discard` | Removes a slot by its key. Work its tab wrote there after the list was shown goes too | Run |
| `src/lib/server/ai/proposals/execute-proposal.ts` | The end of a plan is written after its last receipt. A crash between the two reports a finished plan as interrupted; nothing runs twice | Read |
| `src/lib/credits/registry.gate.test.ts`, `SPDX_ID` | Accepts any word as a license, such as `Nope`; the doc says "well-formed SPDX id" | Read |
| `docs/blueprint/integrity/derivation.md` | Says `blog.revision.author_id` "is set to null" on erasure; the foreign key refuses, and the erasure code clears it | Read |

## Corrections made after seeing results

- One worker made its functions synchronous, which the need allows; the checks now accept both. No result had been counted.
- `durable-step-execution` got two checks between the rounds, because planted faults had passed: an old worker that succeeds while its successor still works, and a result that
  cannot be stored. The second round's guide names both rules.
- It got a third check after the retry. A late edit had left the **author's own example** with a fault: a worker that lost its lease, with no successor, reported the run as `done` with
  steps missing. A planted fault that suddenly passed showed it. Example and checks were corrected, and this fault is now planted too.
- The modules of both rounds, unchanged, pass all three.
- After the retry each guide got a last section, and the examples for steps and sessions were tightened. Neither was tried again.

## Limits

One need and one worker per cell, all the same kind of AI agent as the author, in a session that knows this repository's rules. They were told not to open the project's notes;
their commands were searched, and none opened the repository, an example, the notes or another trial. No human adopter, no real browser, no killed process, no second database connection
(so `SKIP LOCKED` was never contended), one Linux machine. The checks cover what a need states, not everything a record claims.

## Run it

In an empty folder, with `<repo>` as the path of this repository:

```bash
printf '{"type":"module","private":true}' > package.json
printf '{"compilerOptions":{"target":"ES2024","module":"NodeNext","strict":true,"outDir":"dist","rootDir":"src","skipLibCheck":true,"types":["node"]},"include":["src"]}' > tsconfig.json
npm i typescript@6 @types/node@22 @electric-sql/pglite@0.6.4
mkdir src && cp <repo>/pattern-library/review/integrity-adoption/examples/provenance-record.ts src/index.ts
npx tsc && node <repo>/pattern-library/review/integrity-adoption/checks/provenance-record.mjs .
node <repo>/pattern-library/review/integrity-adoption/plant-faults.mjs .            # all faults, several minutes; add a record's id for one
bun <repo>/pattern-library/review/foundations-adoption/carry-along.ts integrity      # reconciliation.json, run in the repository
```

A new trial is set up as in [`../data-adoption`](../data-adoption/README.md#run-it).

## Sources

- [W3C PROV constraints](https://www.w3.org/TR/prov-constraints/): "A valid PROV instance corresponds to a consistent history of objects and interactions to which logical reasoning
  can be safely applied." So the inconsistent records break order, identity and attribution one at a time.
- [Reproducible Builds, stable inputs](https://reproducible-builds.org/docs/stable-inputs/): "one must ensure that the sorting order is not affected by the system locale settings". So a check turns the locale order around.
- [SPDX license expressions](https://spdx.github.io/spdx-spec/v2.3.1/SPDX-license-expressions/): the form of `LicenseRef-` ids. SPDX matches ids without regard to case; the need does not ask for that.
