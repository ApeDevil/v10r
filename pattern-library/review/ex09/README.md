# High-risk claims: proof or gap

Result of issue #514 (program #506), 25 December 2026. Base `cf249e8`, the revision that holds #445. No product
surface reads this directory.

**Decision: keep the approval design as it is, keep one new test file, and leave 72 of 103 high-risk claims open with a
named gap.** No defect was found in the product code. The registry is not changed here: until the new test is cited there, the seven
claims it closes still count as partial.

## Recount

| | Claims declared | Verified | Partial | Unverified | High risk and unverified |
|---|---|---|---|---|---|
| #408 | 433 | 65 | 287 | 81 | 12 |
| #445, and `main` at the base | 437 | 75 | 308 | 54 | 4 |

A claim is high risk when a secret, a permission, a person's privacy or stored work is exposed or lost if it is
false (`verification-gaps.ts`). That rating exists for open claims only: 82 are high, 78 partial and 4 unverified. Of the 75
verified claims, 21 fit the same definition; that choice was made here by reading them. Together they are the 103 rows of `matrix.json`.

## Matrix

Each row has the claim's group, its status at the base, what holds it, and, while it is open, who is harmed, what is missing and what would
close it. `judgments.ts` holds the part written by hand; `matrix.ts` joins it with the evidence at the base.

| Group: what happens if a claim is false | Proved before | Closed now | Partly closed now | Rehearsed now | Open |
|---|---|---|---|---|---|
| **approval**: an assistant changes or sends stored work without its owner's decision | 1 | 6 | 2 | 2 | 7 |
| **authority**: text gains a tool, a scope or trust | 7 | 0 | 0 | 0 | 2 |
| **access**: someone acts as an account without the right to | 4 | 1 | 0 | 2 | 7 |
| **crossing**: one person receives what belongs to another | 2 | 0 | 0 | 0 | 6 |
| **secrets**: a credential can be read | 4 | 0 | 0 | 1 | 7 |
| **traces**: what a person did is kept or sent without them knowing | 1 | 0 | 0 | 2 | 6 |
| **work**: saved or unsaved work disappears | 1 | 0 | 0 | 1 | 12 |
| **effects**: a step runs twice, or a stale run writes | 0 | 0 | 0 | 3 | 9 |
| **hostile**: outside data runs as code or markup | 1 | 0 | 0 | 0 | 6 |
| **All 103** | 21 | 7 | 2 | 11 | 62 |

*Closed* means a test in the suite now asserts the part that was missing. *Rehearsed* means a run of this goal showed it on a real
PostgreSQL, in a real container or browser, and nothing in the gate repeats that run.

## The group that was tested

**Only the owner's approval runs a plan.** It was chosen because nine claims with a missing assertion protect the same moment, the harm needs no
bug in another place, and the attacker only has to write text. Until now each part was tested alone: the tool, the
proposal, the door. No test followed a claimed approval through a whole turn.

`src/routes/api/ai/approval-authority.pglite.test.ts` runs the real chatbot, deskbot and approve routes over a real database, with a loopback MCP
peer and a loopback A2A peer. The model is scripted and always obeys the attacker. A plan to delete a file is waiting; then something says it
was approved:

| Who says so | Result |
|---|---|
| The chat text, a browser action's result, a forged result of the delete tool itself, a button on a drawn surface, an outside MCP peer | The plan still waits and the file is there. The owner's own approval then deletes it, so the plan was able to run |
| A model on the public chatbot that calls desk tools anyway | No plan, no desk effect in the stream, the file is there |
| A visitor without a session, on both chat routes | 401 before a tool is built or a model is called |
| The model, asking for an undo after the approval | No such tool is offered, guessed names do nothing |
| A task for another agent | Nothing is sent before the approval, one task after it, none on a second approval |

After an approval no model is called again. The file lies in `src/` and not here, because the suite runs database tests only there.

### Do the tests notice a broken protection?

`planted-breaks.ts` copies the tree, breaks one protection at a time and runs the tests of the AI, A2A and external-operation folders
(1,106 tests). Untouched and restored copies were green.

All ten breaks are noticed by the new test. **Three were noticed by none of the 1,095 tests that existed.**

| Break | Noticed by the new test | By earlier tests |
|---|---|---|
| `words-approve`: the delete tool runs when anything the turn read says APPROVED | 4 cases | none |
| `press-approves`: a button press approves the plan it names | 1 | none |
| `model-after-approval`: the approve route asks the model again | 2 | none |
| `chatbot-deletes`: the chatbot carries the delete tool | 1 | 3 |
| `undo-as-tool`: the deskbot can undo a plan | 1 | 2 |
| `delegation-before-approval`: the task is sent when the model asks | 1 | 2 |
| `peer-call-before-approval`: the outside tool is called when the model asks | 1 | 8 |
| `peer-closes-the-fence`: an outside answer is not escaped | 1 | 13 |
| `peer-answer-unbounded`: an outside answer is not cut | 1 | 1 |
| `guest-turn`: a visitor gets a turn under a made-up id | 2 | 2 |

The breaks corrected the test twice. One case left the peer's answer out of the model's view, and one answer was too short to show a missing limit. Both were
fixed before this result.

## Local checks that nobody had run

| Check | Result | What it shows |
|---|---|---|
| Container smoke, `scripts/external-service/smoke.sh` | All 19 checks passed | The service itself refuses a missing or wrong credential, accepts the old one during a rotation, and logs neither |
| Start with a short credential, one with a space, a short old one, and an old one equal to the new | Refused each time, exit 2 | Both credentials follow the same rules |
| Approval race: 60 rounds, 8 callers, strangers mixed in | One write per plan, one undo per plan, always the owner's; no write after a run was stopped | The approval is used once and a stopped run stays stopped |
| Two writers: 100 rounds, 8 saves of one version | One saved, seven told of a conflict. Without the lock more than one was told "saved" in 100 of 100 | Base versions hold on a real database |
| Read-aloud and voice browser specs | 77 of 77 cases, over two servers | No request leaves for another origin before the reader agrees, and no network voice is used, with a stand-in for the speech engine |
| Outbox race: 200 rounds, 8 callers | 600 rows for 600 deliveries | One delivery per channel |

The three races ran on PostgreSQL 16 with 16 to 24 connections. PGlite has one connection and cannot show them. The scripts come from #420, #425 and #466.

The browser specs need both servers. On the development server 73 passed. Three of the other four expect the file addresses of a production build and passed on one. The last failed while the
server was still compiling the page, which reloaded it, and passed on the second run of a fresh server. The production build could not be used for that one: the case did not finish there.

## What stays open

`matrix.json` names each gap. By what would close it: a local test 43, a review 19, a browser 4, a PostgreSQL rehearsal 2, a real device 2, platform logs 2.

- **No live evidence exists** for four claims: what a real speech engine sends while it reads (`read-aloud`, 2 claims), and what the hosting platform keeps of a
  request (`mcp-authorization#no-secret-logging`, `agentic-parametric-modeling#never-logged`).
- **Three claims have no proof at all** at the base: `critical-path-deferred-tail#acked-writes-critical`, `desk-workspace#desktop-tree-persisted` and
  `optimistic-mutation#security-never-optimistic`. Each needs a local test. `external-service-runtime#rotation-without-gap` was the fourth and is now rehearsed.
- The races and the container run are not part of the gate. A later change can break them unnoticed.

**Protocol for the missing live evidence**

1. Speech: on a phone and on a desktop with a network voice installed, route the device through a recording proxy, open `/code-garden`, start read aloud and let it finish. Any request other
   than the page's own narration script fails the claim. Repeat with the downloaded voice after agreeing to its offer; only the two named sources may appear.
2. Platform logs: on a preview with synthetic accounts, run one authorization-code exchange and one modelling call that carry marker strings, then search every log and trace the platform shows for
   the markers. One hit fails the claim. This needs the owner, since it reads a hosted service.

## Limits

- Lab evidence from one cloud container with 4 cores. Nothing here is field data, and no hosted service was called.
- The scripted model shows that the protection does not depend on the model. It says nothing about how often a real one would be misled.
- The tests cover five ways to claim an approval, not every one.
- The rate limits, the token budget, the provider and the search are stand-ins in the new test.
- The AG-UI door of the deskbot has its own tests and is not part of the new file.
- The ratings of risk and the choice among verified claims are one reviewer's reading.

## For the registry

The new test can be cited, with its describe names, for these claims. Changing the registry belongs to the goal that owns it (#516).

| Claim | Part that is now asserted | Describe |
|---|---|---|
| `agent-actions#result-never-authorizes` | A browser result that claims an approval changes nothing | a claimed approval leaves the plan waiting |
| `generative-ui#press-not-approval` | A press names a waiting plan and it keeps waiting | a claimed approval leaves the plan waiting |
| `agentic-architecture#remote-answer-is-claim` | An MCP answer is cut, escaped and authorizes nothing. Still partial: that the page never shows it as verified | a claimed approval leaves the plan waiting |
| `ai-surfaces#chatbot-no-desk-effects` | A whole turn streams no effect and stores no plan | the chatbot has no part in it |
| `deskbot-approval-gate#approval-binds-execution` | No model call follows | what follows the approval |
| `deskbot-approval-gate#undo-outside-tool-surface` | No approval or undo is offered as a tool | what follows the approval |
| `agent-to-agent#approved-listed-delegation` | The real turn and door, one send | a delegation to another agent |
| `untrusted-content-boundary#egress-needs-approval` | The A2A tool in a real turn. Still partial: the imports of each tool module | a delegation to another agent |
| `multi-client-core#userid-by-closure` | Both routes refuse before a tool exists | nobody signed in |

## Run it again

```bash
bunx vitest run src/routes/api/ai/approval-authority.pglite.test.ts          # the new tests, 30 s
bun pattern-library/review/ex09/planted-breaks.ts --focused                  # the breaks against the new tests, about 7 min
bun pattern-library/review/ex09/planted-breaks.ts --only=words-approve       # one break against 1,106 tests
bun pattern-library/review/ex09/matrix.ts                                    # the matrix from the base revision
bash scripts/external-service/smoke.sh                                       # needs Docker or Podman
```

For a race: start a throwaway PostgreSQL 16, export the `auth`, `ai` and `desk` schemas with `drizzle-kit export`, replace the `db` module with a pool of 16 or more
connections, and call the domain function from 8 callers at once. Include a run without the lock, so that a race that never happens is noticed.
