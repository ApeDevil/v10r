# Do the critical tests notice incorrect behavior?

Experiment of 25 December 2026 for issue #438. No product surface reads this directory.

**Decision: keep the breaks and the runner as a tool to run on demand, keep the new tests in the suite, add no mutation gate and no score.**
The tests that the registry cites noticed 49 of 60 deliberate breaks. Of the other eleven, five are noticed by tests that the registry does not cite,
three do no harm, and three were real gaps. The work itself showed four more. All seven gaps are closed. No defect was found in the product code: in every gap the code was right and
only the proof was missing.

## Method

1. `incorrect-behaviors.ts` holds the breaks. Each names one registry guarantee, says what a user or attacker would meet, and changes one place in the code.
   They cover 13 records: access, tenant isolation, secrets, stale writes, duplicate work, untrusted text, outbound calls, caches and declared limits.
2. `run.ts` copies the working tree to a temporary folder and runs the tests that the registry cites for the guarantee three times: untouched, broken, restored.
   The untouched and restored runs must be green, or the break counts as a problem and not as a result. The working tree, its evidence records and any service stay untouched.
3. A break is **detected** when a cited test fails, **detected elsewhere** when only another test in those files, or one listed in `uncitedTests`, fails, and **survived** when none does.
   A break that only stops a file from loading is **invalid**: it proves nothing. There were none.
4. Each survivor was read. It got a test when the behavior harms someone, and a written reason in `tolerated` when it does not.

Base `8a43151` for the first run, `6e45061` for the second, which includes main at `02d1667`. One container, 4 cores, 15 GB, Node 22, Bun 1.4.5, vitest with PGlite.
`results.json` holds both runs per break. Breaks from earlier work (#80, #112, #420, #437) were not repeated. Payments have no registry record and belong to #265.

```bash
bun pattern-library/review/test-sensitivity/run.ts --only work- --workers 1     # one area
bun pattern-library/review/test-sensitivity/run.ts --workers 2 --out all.json   # everything
```

It ends with an error when a break survives without a reason, or when a baseline is not green.

## Result

| | First run | With the new tests |
|---|---|---|
| Detected by a cited test | 49 | 57 |
| Detected elsewhere | 1 | 4 |
| Survived | 10 | 3 |
| All breaks | 60 | 64 |

The last four breaks were added during the work, so the first run does not have them.

## The gaps, and what closed them

No test in the whole suite noticed the first four. The last three were missed by the tests of the module and its neighbours.

| Break | What nobody noticed | Now noticed by |
|---|---|---|
| `keys-reseal-overwrites-provider-key` | The key rotation could overwrite an AI key that was replaced meanwhile. The same rule was tested for name sources only | `encryption-reseal.pglite.test.ts` |
| `rag-parent-search-every-owner` | Other people's closer text took the places of the user's own in the search over paragraphs. It never reached the user, since a later read filters by owner | `source-scope.pglite.test.ts`, for all tiers |
| `work-key-ambiguous` | Two owners could share one result if their names and work spelled the same text | `work-coalescing.test.ts` |
| `save-file-and-sheet-unlocked` | Two saves at the same moment both won | `two-editors.pglite.test.ts` |
| `work-starts-for-nobody`, `work-gone-caller-counted`, `work-failure-not-told` | A caller already gone started work or was counted as waiting, and a caller that could give up was never told about a failure | `work-coalescing.test.ts` |

**Noticed, but not by what the registry cites.** A test exists and only the citation is missing:

| Break | Noticed by |
|---|---|
| `access-other-client-consent`, `access-liveness-fails-open` | `mcp/pattern-read/pattern-read.pglite.test.ts`, which uses the same check for another service |
| `egress-certificate-name` | `peer-egress.test.ts` and `pinned-fetch.test.ts` |
| `rag-graph-seeds-every-owner` | `tiers/graph.pglite.test.ts` |
| `rag-vector-search-every-owner` | Neighbouring tests in the cited file |

To know this, nine breaks were put into one copy of `8a43151` and the whole suite ran once: 10,596 tests in 11 minutes. Failures of gates that only compare files were not counted. A test
written for the two access breaks was removed again once this run showed that one existed.

## What still survives, and why that is fine

| Break | Reason |
|---|---|
| `rag-final-read-every-owner` | Both searches before it filter by owner, so no foreign id arrives there. A test could only pin the text of the query |
| `save-sheet-unlocked` | The file row is locked first. On PostgreSQL 16, 0 of 100 rounds lost a save without the sheet lock |
| `outbox-claims-locked-rows` | The claim is one statement, so another worker waits a moment. Nothing is sent twice. A test was written and removed again: it only compared SQL text |

**The test database cannot show a race.** PGlite is one connection, so a missing lock changes nothing there. On a real PostgreSQL 16, with four saves of the same version per round and 100 rounds, more than one
save won in 0 rounds as the code is and in 100 rounds without both locks. The permanent test therefore checks that a lock is taken before the version is read. That is
weaker than the race itself, and it is the only new test that looks at a statement instead of a result.

## Compared with a generic tool

StrykerJS 10.2 on the two smallest modules, `work-coalescing.ts` and `cache/tiered.ts`, with every unit test beside them, one worker:

| | Chosen breaks | StrykerJS |
|---|---|---|
| Changes tried | 8 | 226 |
| Time | 90 s, 3 runs each | 234 s |
| Left unnoticed | 1 | 43 |
| Worth a test | 1 | 6, for 3 behaviors |

The two found different things. No generic change produces a glued key. In return the chosen breaks had missed the three behaviors in the last row of the gap table, which came from this
trial. The other 37 were log texts, exact boundary seconds, second defences and memory bookkeeping. The score itself said nothing:
with only the module's own test file it was 63 %, with the neighbouring files 81 %, for the same code. StrykerJS stays out of the dependencies. Running it once on a small module without I/O is worth
the time when that module is written or changed.

## Cost

| Tests cited for the guarantee | One run |
|---|---|
| Unit tests | 3 to 5 s |
| PGlite tests | 13 to 27 s |
| `mcp-authorization` | about 50 s |

Everything takes 15 minutes with three workers. As a gate it would multiply the time of `validate`, and it would mostly repeat itself: a break only changes its answer when its code or its tests change. Running all tests that import
a broken file (`--wide`) took about five minutes per run for a widely used file.

## Which checks are permanent

- The new tests run with `validate`. There are six, in files that already existed, and together they add about 0.1 seconds.
- The runner does not. Run the area with `--only` when one of its guarantees, or a test cited for it, changes, and add a break when a new critical guarantee is recorded. A break whose code has moved stops with a message instead of passing.

## Proposed card changes

For the registry reconciliation in #445. Nothing in `registry.json` was changed here.

| Guarantee | Add as evidence |
|---|---|
| `mcp-client#egress-pinned` | `src/lib/server/http/peer-egress.test.ts`, `src/lib/server/http/pinned-fetch.test.ts` |
| `mcp-authorization#revocation-next-request` | `src/lib/server/mcp/pattern-read/pattern-read.pglite.test.ts` |
| `layered-rag#single-tenant-filter` | `src/lib/server/retrieval/tiers/graph.pglite.test.ts` |
| `versioned-document-session#base-version-cas` | `src/routes/api/desk/files/[id]/two-editors.pglite.test.ts` |

## Limits

- The breaks were chosen by the one who also judged them, so 49 of 60 says which gaps exist here. It is not a rate for the whole suite.
- Lab values from one container that ran other work at the same time. Each break ran once per revision; seconds show a size, not a precise cost.
- `access-foreign-audience` is noticed only because the refusal changes from 401 to 403. No test uses a token for another service that also carries the right scope.
- Browser tests, live checks and Redis or Neo4j lanes were not part of it.

## Sources

- [Practical Mutation Testing at Scale: A view from Google](https://arxiv.org/pdf/2102.11378): a score for a whole codebase is too expensive and gives nothing to act on, and many changes that survive do not deserve a test. This led to chosen breaks, no
  score, and a reason for each survivor.
- [StrykerJS vitest runner](https://stryker-mutator.io/docs/stryker-js/vitest-runner/) and its [incremental mode](https://github.com/stryker-mutator/stryker-js/blob/master/docs/incremental.md): the incremental mode does not see changes in dependencies or the
  environment, so a saved result would not replace a fresh run in a gate.
