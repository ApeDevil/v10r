# Does the guidance say what the code does?

Result of issue #518 (program #506), 26 December 2026. Base `2f68392`. No product surface reads this directory.

**Decision: fourteen published statements were wrong and are corrected where they are written. Four faults in the code are named, not hidden, and stay open for #543.**
`../../guidance-behavior.test.ts` holds the two subjects that drifted most: what limiters do without Redis, and what an adopter copies from the MCP client card.

## What was compared

| Published statement | Compared with | Result |
|---|---|---|
| Limiters without Redis, on pages, showcases and cards | `createLimiter` run with an absent, a failing and a slow store | Seven statements wrong |
| Rate limit showcase: what each limiter counts by | `guard.ts`, `hooks.server.ts`, and the page in a browser | Two rows wrong |
| `mcp-client`: which files and packages to copy | The imports, and the files copied into an empty project | Wrong |
| `mcp-client`: the three egress files stand alone | Their imports | Right |
| `mcp-client`: names that differ only in case are withheld | `projection.ts` | Right in the document, missing on the card |
| `mcp-client.md`: dev dependency; at most 8 pages; schemas checked | `package.json`; `../ex25/reproduce-findings.ts` | The first wrong; the others are faults in the code |
| `external-operations.md`: A2A is not wired | `external-approval.ts`, and the same page further down | Two statements wrong |
| `agent-actions`: its grade, what continues a turn, what a timeout means | The derived grade; the session's code, read; the runner, run | Grade wrong; one fault known from #516; the abort was missing on the card |
| `mcp-authorization`: an error answers 503, a revoked authorization is refused at once | `resource-access.ts`, `application-authorizations.ts`, read | Right. Missing: silence waits, and an old token works again after a new consent |
| Browser claims of twelve UI records (#517) | `ui-showcases.spec.ts` on a production build of this branch | Right, 19 of 19 tests |

## What was wrong

| Where | It said | The code |
|---|---|---|
| `mcp-authorization.md`, `request-driven-development.md`, the rate limit showcase, a comment on the legal page | Limiters refuse everyone in production without Redis | Each instance counts on its own, with the same limit |
| `external-service.md` and a claim of `external-service-runtime` | The lab refuses when its limiter store is gone | It refuses only while the store is slow. The cited test already said so |
| `cost-exposure-inventory.md` | The limit per email fails closed | The same |
| Rate limit showcase, two rows | The AI limit counts by address; the sign-in limit is `rl:auth` | By user; `ratelimit:auth` |
| `mcp-client.md` | The MCP client package is a dev dependency | It is a dependency |
| `external-operations.md`, two places | A2A has no adapter | It has one when the operator lists peers |
| `agent-actions.md` | The registry grades it `implemented` | `demonstrated` |
| `mcp-client` card | 14 files and one package | 14 files run. Checking types needs 2 more, and `ai` |

`velocity/runtime.md` gave a reason for refusing during an outage, which no limiter does. It now gives the reason for counting.

## Card changes that #530 proposed

| Record | Applied | Not applied, and why |
|---|---|---|
| `mcp-client` | Package and version, `listMaxPages`, names without regard to case, where "at most once" is explained, the file count | One `tools/call` for each approval inside the fetch: a worker's own design, v10r does not do it |
| `mcp-authorization` | The resource half alone sends no email; a time limit for keys and database | "Three files are enough": they import v10r's database and sign-in, 133 files, so the card says rebuild. Counting for each person in the database: v10r does not do it |
| `agent-actions` | History kept by a server, the abort signal, an approval beside a settled action | The order of screen actions and approvals, and what a new question gives up: the workers' designs, nothing here to compare with |

## Faults in the code, for #543

No guarantee was softened: the documents still state the intended bound and say that it does not hold yet. The first three were run again on this branch, the fourth was read.

| Where | Fault | Where adopters are told |
|---|---|---|
| `mcp-client/peer-tools.ts`, `listPeerTools` | The bound of 8 pages never applies; the package reads up to 64. The bound of 64 tools is a separate check | Card and document |
| `mcp-client/disclosure.ts`, `conformsToSchema` | Two schemas with one `$id` are both judged by the first | Card and document |
| `auth/application-identity.ts`, `cleanName` | U+2028 and U+2029 stay in a declared name, and the cut at 80 can halve a character. Protected path | Here only |
| `desk-bot-session.svelte.ts` (from #516) | A step with a settled client action and an open approval continues | Card |

Two tests expect the first two faults. Whoever fixes one sees its test fail and drops the note in the same change.

## Does the check notice a mismatch?

Six drifted statements, shortened, are planted one at a time in a page that is otherwise fine. All six are found. So is a wrong file count on the card.

## As an outside adopter

In an empty folder, by hand:

- The 14 files the card names run with `@modelcontextprotocol/client` alone: they list a partner's tools. A strict type check fails until the 2 type files and `ai` are there, and is then clean.
- The three examples of #530, built outside the repository, pass their checks: 21 of 21, 17 of 17, 18 of 18.

## Limits

- The search reads English sentences about limiters and an outage. A claim spread over two sentences, or unusual words, passes it. The dated records of the ontology work are left out on purpose.
- The sample follows reported drift. It does not say how much of the rest is wrong.
- Local runs with stand-ins: no real Redis outage, partner or assistant. No new trial with fresh workers.

## Run it again

```bash
bunx vitest run pattern-library/guidance-behavior.test.ts
bun pattern-library/review/ex25/reproduce-findings.ts    # with the values of .env.placeholder
```
