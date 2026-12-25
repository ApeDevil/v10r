# Partial claims made complete: who may approve an assistant's action

Result of issue #516 (program #506), 25 December 2026. Base `14caddb`, the revision that holds #542. No product surface
reads this directory.

**Decision: count eight of these eighteen claims as verified and leave ten partial, each with its reason.**
No claim was reworded, added or removed, no proof requirement was changed, and no product code was touched. One defect came to light; it is
described under "What stays partial".

## Why this group

#514 sorted the high-risk claims by what would close them. The group "approval" had most of its proof already written: 17
open claims over nine records that state one rule together. Only its owner's approval lets an assistant change stored work or send it elsewhere. #514
added a test of whole turns that no claim cited yet. An eighteenth claim, `multi-client-core#userid-by-closure`, belongs here because its missing half is in that same test.

## Comparison by claim

| | Declared | Verified | Partial | Unverified |
|---|---|---|---|---|
| Base | 437 | 75 | 308 | 54 |
| Now | 437 | 83 | 300 | 54 |

The set of claim ids is the same, and the text and proof requirement of all 437 are identical. Outside this table no claim changed its status.
With its last open claim verified, `ai-surfaces` is derived as proven. It is the second such record of 196; nobody set that by hand.

| Claim | Base | Now | What decided it |
|---|---|---|---|
| `deskbot-approval-gate#approval-binds-execution` | partial | verified | Group of 4. New to the group: no model is called after the approval |
| `deskbot-approval-gate#undo-outside-tool-surface` | partial | verified | Group of 3. New: only the create tools and the approved replay call the executor, a restore is recorded as the asking user, and no turn offers an undo |
| `deskbot-approval-gate#undo-owner-only` | partial | verified | One check. New: the claim itself refuses a stranger, and it is the only way an undo starts |
| `ai-surfaces#chatbot-no-desk-effects` | partial | verified | Group of 2. New: a whole turn whose model calls desk tools anyway |
| `generative-ui#press-not-approval` | partial | verified | Group of 3. New: a press that names a waiting plan, in a turn with only read and view tools |
| `multi-client-core#userid-by-closure` | partial | verified | Group of 2. New: the third route refuses too, and the three are all routes that start a turn |
| `agent-actions#client-tool-not-server` | partial | verified | Group of 4 existing checks, read together |
| `agent-to-agent#remote-answer-is-claim` | partial | verified | One check. New: all 14 refusal codes say `verified: false`; a new code without a case fails the type check |
| `agent-actions#result-never-authorizes` | partial | partial | See below |
| `agent-actions#continue-only-settled` | partial | partial | See below |
| `agentic-architecture#remote-answer-is-claim` | partial | partial | See below |
| `agent-to-agent#approved-listed-delegation` | partial | partial | See below |
| `untrusted-content-boundary#egress-needs-approval` | partial | partial | See below |
| `deskbot-approval-gate#approval-single-use` | partial | partial | See below |
| `deskbot-approval-gate#tool-layer-sentinel` | partial | partial | See below |
| `ai-tool-harness#single-mutation-door` | partial | partial | See below |
| `ai-tool-harness#risk-tier-approval` | partial | partial | See below |
| `mcp-client#external-user-origin-write` | partial | partial | See below |

A group counts only where each clause of the claim is held by a named member; the reason stands beside it in `registry.json` as `combined.why`.

## What stays partial

| Claim | What is now shown | What is missing |
|---|---|---|
| `agent-actions#continue-only-settled` | A reloaded thread does not continue | **A defect.** When one step holds a settled client action and a request for approval, the browser starts another model turn while the plan waits. The plan itself still needs the owner's approval, so nothing is changed or sent without it. The fix is in `desk-bot-session.svelte.ts`, outside this issue |
| `agent-actions#result-never-authorizes` | A browser result that claims an approval changes nothing | The claim puts every change to stored data behind an approval, and creating a file needs none by design. The owner decides: narrow the claim or gate creation |
| `untrusted-content-boundary#egress-needs-approval` | No internal tool reaches a door to another party through any import, and a real turn sends nothing before the approval | Search tools send the query to the configured embedding provider. Whether that is "another party" is a decision about the claim |
| `agentic-architecture#remote-answer-is-claim` | An MCP answer is cut, escaped and authorizes nothing | A test that the page shows an MCP answer as the peer's claim |
| `agent-to-agent#approved-listed-delegation` | A real turn and the real approve route send one task | Two approvals at the same moment, on a real PostgreSQL |
| `deskbot-approval-gate#approval-single-use` | Nothing new | The same race. #514 ran it 60 times by hand; no gate repeats it, so it does not count |
| `deskbot-approval-gate#tool-layer-sentinel` | Nothing new | A single rule: no module of the application calls `requiresApproval(risk)`; each tool asks on its own and the tests compare |
| `ai-tool-harness#single-mutation-door` | Nothing new | The one function checks scope and baseline; the approval is checked before it, by the route |
| `ai-tool-harness#risk-tier-approval` | Nothing new | The claim includes a reason about people, approval fatigue, that no test can hold |
| `mcp-client#external-user-origin-write` | Nothing new | #445 suggested to read its two checks as one group. That does not hold: a tool with a destructive hint is classed as destructive, where the claim says write |

## Do the new tests notice a broken protection?

Eight breaks were added to `../ex09/planted-breaks.ts`, which breaks one protection at a time in a copy of the tree and runs 1,154 tests. Each new
assertion turns red for its own break. The untouched copy was green.

| Break | New assertion | Earlier tests |
|---|---|---|
| `open-second-door`: the AG-UI route runs a turn for nobody | red | 1 red |
| `undeclared-door`: a fourth route starts turns | red | none |
| `undo-through-executor`: the undo calls the tools' executor | red | none |
| `undo-recorded-as-assistant`: a restore is recorded as the assistant's change | red | none |
| `claim-by-stranger`: the claim of an undo asks for no owner | red | 1 red |
| `refusal-verified`: one refusal says it was verified | red | none |
| `egress-behind-import`: a module behind an internal tool reaches other agents | red | none |
| `reload-continues`: a reloaded thread starts a turn | red | 3 red |

`chatbot-deletes` from #514 now also turns the press case red.

## Limits

- Local tests with a scripted model and PGlite in one cloud container. No hosted service, live model or field data.
- The searches for callers read source text. A call through a renamed import would pass them.
- Whether a group covers its claim is one reviewer's reading. Each reason is written down so that it can be disputed.
- `authoring.test.ts` copies a record without its evidence. Its copy now drops the groups too, since they name that evidence.
- The race and the live answer of a real peer are not repeated by any gate.

## Run it again

```bash
bunx vitest run src/routes/api/ai/approval-authority.pglite.test.ts src/lib/server/ai src/lib/server/a2a src/lib/components/desk/panels/bot
bun pattern-library/review/ex09/planted-breaks.ts --only=undeclared-door,refusal-verified   # about 25 s for each break
bun run patterns:gaps --partial                                                             # every partial claim and what it needs
```
