# Do the critical tests notice incorrect behavior?

Experiment of 25 December 2026 for issue #438, extended the same day for #515 (own section below). No product surface reads this directory.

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

StrykerJS 10.2 on two small modules, `work-coalescing.ts` and `cache/tiered.ts`, with every unit test beside them, one worker:

| | Chosen breaks | StrykerJS |
|---|---|---|
| Changes tried | 8 | 226 |
| Time | 90 s, 3 runs each | 234 s |
| Left unnoticed | 1 | 43 |
| Worth a test | 1 | 6, for 3 behaviors |

The two found different things. None of the 226 changes produced a glued key. In return the chosen breaks had missed the three behaviors in the last row of the gap table, which came from this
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

## Extension: identity, consequences and personal data (#515)

The first experiment could only address guarantees that a registry record states as an invariant. This one covers what lies outside: sessions, second factors, rights, sign-in on another device, cross-site
requests, service callers, stored credentials, rate limits, approvals and undo, calls to other services, deletion and export of personal data, consent and retention.

**Decision: the 103 new breaks join the tool, the new tests join the suite, and there is still no gate and no score.** The first run had 99 new breaks and one old one whose code had moved. 78 were noticed and 22 were not.
Of the 22, three are noticed by tests that nobody cites, two do no harm, and 17 were real gaps. Sharper breaks showed two more. All 19 are closed: with the new tests 103 of 104 are noticed, and the last one does no harm.
In every gap the product code was right. One of the new tests found a small defect beside it, described below.

**Method, what changed.** Everything from the first experiment stays. In addition, a guarantee can now be a whole record without invariants (`gdpr-data-rights`), which runs every unit and database test it cites, or
`unrecorded:<topic>` where no record exists, which runs only the tests that the break names. For such a topic "detected elsewhere" is the best possible answer. Before a gap was called a gap, 17 breaks went into one copy
of `cf249e8` and the whole suite ran once: 11,145 tests in 6 minutes. A second copy, of `76ef05a`, took three more. No test noticed any of the 20. The three failures in each copy were two checks that compare files with their published
copy and one that needs a Git checkout.

| Break | What nobody noticed | Now noticed by |
|---|---|---|
| `session-revoked-without-store` | Without Redis, a revoked session worked until its cookie ran out | `account/session-standing.pglite.test.ts` |
| `session-row-expired`, `session-row-suspended` | A session that had expired, or whose account was suspended, counted as live when its row was read | the same file |
| `factor-change-signs-out-everyone` | Changing a second factor ended the sessions of every account | the same file |
| `factor-disabled-siblings-stay` | Turning two-step verification off left all other sessions signed in | the same file |
| `session-unconfirmed-reaches-guards` | A session that neither store could confirm kept its user. The existing outage test passed for another reason: with the database down, the session cannot even be read | `account/unconfirmed-session.test.ts` |
| `admin-id-by-fragment` | An account whose id is a part of an admin id became an admin | `http/guards.test.ts` |
| `telegram-secret-unchecked`, `telegram-open-without-secret` | Anyone could send messages to the Telegram webhook. No test loaded that route | `telegram/telegram-webhook.test.ts` |
| `undo-overwrites-later-work`, `undo-deletes-later-work` | Undo replaced a name the user gave later, or deleted text written later. Only a later edit of a sheet was tested | `revert-proposal.pglite.test.ts` |
| `approval-renames-moved-file` | An approved rename replaced a name the user gave after the review. The title of the test said rename or delete, its body only deleted | `ai/tools/desk-execute.test.ts` |
| `external-check-failure-passes` | A call went out although the check before it broke | `external-operations/execution.pglite.test.ts` |
| `external-lost-answer-as-unsent` | A call that may have arrived was reported as never sent | the same file |
| `external-sent-without-marker` | A run that had lost its claim still sent the call | the same file |
| `external-claimed-twice` | Without both state checks, one approval could be claimed twice. The race test passed, because the approval before the claim already decided it | the same file |
| `erasure-forgets-files` | A profile picture that could not be deleted stayed for good. Other images had a second check | `privacy/erasure-fence.pglite.test.ts` |
| `export-comments-of-everyone`, `export-applications-of-everyone` | The personal data export contained comments and connected applications of all users | `privacy/report-ownership.pglite.test.ts` |

**Noticed, but not by what the registry cites**

| Break | Noticed by |
|---|---|
| `grant-revoked-still-listed` | `auth/authorization-boundary.pglite.test.ts` |
| `approval-claimed-in-any-state` | `db/ai/proposals.pglite.test.ts` |
| `retention-forgets-graph-duty` | `retrieval/retirement.pglite.test.ts` |

**What still survives.** Only `device-redeemed-after-expiry`: signing out deletes the session row, and the check that remains sees that. A session that runs out by itself in the minutes between approval and redemption was valid
when it approved. `device-redeemed-after-sign-out` removes both checks and is noticed.

**The defect.** `claimExternalOperation` means to answer "claim lost" when the call is no longer pending, but it recognizes the rollback by `error.name`, which Drizzle sets to `DrizzleError`, so it throws instead.
Nothing is claimed or sent, and in today's flow the check of the proposal answers first, so nobody meets it. This is also why `external-claim-skips-proposal`, harmless by itself, turns a test red.
Comparing with `instanceof TransactionRollbackError` repairs it. The file is a protected path and outside this area, so it was left as it is.

**False alarms.** Every noticed break was read, since a red test does not say why it is red.

- `approval-ignores-moved-file` was noticed for the wrong reason: it removed the reviewed state altogether, so every plan was refused and nothing was overwritten. Three breaks that really overwrite, rename or delete
  a changed file replace it, and one of them was a gap.
- `approval-by-a-stranger`, `undo-by-a-stranger`, `external-by-a-stranger` and `undo-twice` turn tests red because the database itself refuses the row. The code check could disappear and the user would see an error, not a stranger's action.
- Three of the 22 looked like gaps only because no record cites the test that notices them. One more was first filed there from reading the tests, and the second run proved that wrong.

**Cost.** The first run took 33 minutes and the second 34, with three workers; repeating 22 breaks after the last tests took 9. One run of the tests for a break takes 3 seconds to one minute, 16 seconds in the middle. The new tests themselves take
about 2 seconds. Loading the whole request chain for `unconfirmed-session.test.ts` takes longer, 26 seconds on the busy container.

**Proposed card changes.** `registry.json` was not changed here. The tests of the first table and the second one can be cited for `resilience-policy#fallback-drops-privileges`, `grant-requests`, `admin-area`,
`deskbot-approval-gate`, `mcp-client`, `gdpr-data-rights` and `data-retention`. Session revocation, factor changes, sign-in on another device, authorization redirects, cross-site requests and service callers have no record at all.

**Limits.** The limits below apply here too. Of the 64 older breaks only the one whose code had moved ran again; for the others it was checked that their code still occurs exactly once. The statement check in
`report-ownership.pglite.test.ts` shows that every read of the export names the account, not that it filters by it; only comments and applications are compared as results.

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
