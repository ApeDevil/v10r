# Can a stranger adopt the patterns that let an assistant reach further?

Trials of 25 December 2026 for issue #530, with the method of [`../data-adoption`](../data-adoption/README.md). Library revision `cf249e8`. No product surface reads this directory.

**Decision: yes for the three records tried, `mcp-client`, `mcp-authorization` and `agent-actions`, from the card and its links alone.** Six fresh workers, two for each need, built plain TypeScript modules that pass
111 of 112 hidden checks. The one miss is a rule that stands only in a design document. The cards need no guide to be adopted; they do need the additions below, because the workers
had to design the same missing parts each time. Three faults they noticed in v10r's own code are confirmed here by a run.

**122 of the 196 records remain assessed only.** They are listed at the end.

## Where every record stands

`reconcile.ts` reads the seven group folders, this one and the tasks of [`../../bench/implementation-accuracy`](../../bench/implementation-accuracy/README.md), and stops when an id is unknown, missing or listed twice.
`reconciliation.json` has one row for each record.

| Status | Records | Meaning |
|---|---|---|
| Tried | 56 | A fresh worker built it from the card, judged by hidden checks: 53 before, 3 here |
| Benchmark task | 14 | One small change that the pattern fits, with the library at hand. Weaker: it does not show that the record can be adopted whole |
| In part | 4 | Touched inside the trial of another record |
| Assessed only | 122 | Read and judged by the reviewer. No independent adoption |

Two counts in earlier reports differ from these. `markdown-pipeline` and `desk-mobile-chrome` were tried in part, not whole; `source-of-truth-gate` was tried in part and is also a benchmark task, and counts as that.
The application benchmarks (`../../bench/application-delivery*`) offered the library as a whole and say nothing about single records.

## Why these three

A cluster had to be untried by any worker or benchmark, testable without outside services, and costly when adopted wrongly.

| Cluster | What a wrong adoption does | Decision |
|---|---|---|
| **`mcp-client`, `mcp-authorization`, `agent-actions`** | Sends secrets to strangers, acts twice in another company's system, opens accounts to a withdrawn app, changes data that nobody approved | **Tried**: the most severe and least reversible, and all three run against local stand-ins |
| `ai-token-budget`, `resource-entitlement`, `ai-cost-monitoring` | Spends too much | Not chosen: two of them have a benchmark task. `resource-entitlement` is the next candidate |
| `notification-outbox`, `notification-channels`, `notification-settings-matrix`, `web-push` | Loses or repeats messages | Not chosen: the outbox has a benchmark task. The other three are next after that |
| `passwordless-auth`, `oauth-sign-in`, `passkeys` | Lets strangers in | Not testable locally as a pattern: settings of a package, a mail server, an outside provider, an authenticator |
| Principles and workflows (19) | Nothing by itself | A module cannot show that a principle was adopted |

## Method

1. `needs.md`, `checks/` and `examples/` were committed before the first trial (`daf23ad` on the branch). A blank project passes no check.
2. Each worker (a smaller model than the author, the same for all six) got its need, `worker-instructions.md`, a blank project (Node 22, TypeScript 6, PGlite for its types) and the kit that asks the published offline package and opens links at the fixed revision. Nothing else was
   installed. Every read was logged.
3. No check ran while a worker was working, because an earlier trial leaked that way.
4. Each finished module was checked three times, with the same result every time.

People, tokens, partners and the language model are made up and local. Partners are HTTP servers on loopback that lie, hang, drop the connection and redirect.

## Results

| Need | Record | Checks passed, worker 1 and 2 | Worked on try | Library files opened | KB read | Seconds | Tokens (thousand) |
|---|---|---|---|---|---|---|---|
| `outside-tools` | `mcp-client` | 21 and 20 of 21 | 1, 1 | 13, 13 | 223, 188 | 293, 275 | 185, 171 |
| `connected-apps` | `mcp-authorization` | 17 and 17 of 17 | 1, 1 | 9, 6 | 132, 67 | 178, 138 | 153, 136 |
| `screen-actions` | `agent-actions` | 18 and 18 of 18 | 1, 1 | 5, 6 | 75, 75 | 126, 123 | 138, 135 |

"Worked on try" is the worker's own statement. All reports are in `trials.json`. Packages added: `@modelcontextprotocol/client`; `jose` and `@modelcontextprotocol/sdk`; none. No service, key or environment variable was needed.

**The miss.** Two tools of one partner, `find_it` and `FIND_IT`, got names that differ only in case. The need asks for unique names, and these are. The document `docs/blueprint/ai/mcp-client.md` refuses
names that are equal without regard to case; the card does not say so. The worker had opened that document.

**Do the checks notice a fault?** `plant-faults.mjs` puts 74 faults into the examples, one at a time. All are caught.

**What the numbers do not show.** There was no group without the library. In #436 agents without it did almost as well, so this result says that the cards are sufficient and do not mislead, not that they are the reason.

## Hidden prerequisites

Found by both workers of a need unless marked "one".

| Record | Not on the card |
|---|---|
| `mcp-client` | The package and its version. That sending at most once needs a stored claim and a mark before the send (only in `external-operations.md`). Which habits of the package can send twice or wait longer: following pages by itself, reopening a stream, answering `input_required`. A time limit for the name lookup (one). `canonical-json.ts`, which the named files import (one) |
| `mcp-authorization` | A time limit for the keys and the database: v10r's code turns only an error into 503, not silence. How to count for each person over all servers with a database alone. Which half is needed when another server issues the tokens; then no email is needed. Which refusal wins when a banned person's token also lacks the scope (one). That a token from before a withdrawal works again once the person reconnects, until it ends (one) |
| `agent-actions` | What changes when the server keeps the conversation: open calls are stored, and each result and decision is claimed once. What a new question does to open calls. The order when one step holds screen actions and an approval. A limit for questions to the model, not only for screen actions. That an action reported as `timed_out` must not go on acting (one) |

## Proposed card changes

Not applied: the registry is outside this goal's area.

| Record | Change |
|---|---|
| `mcp-client` | Note: name `@modelcontextprotocol/client` 2.4 and set `listMaxPages`; allow one `tools/call` for each approval in the fetch itself. Note: "at most once" is in `external-operations.md`: claim, mark, send. Note: names must differ without regard to case. Correct "14 files": outside this repository only the three egress files were taken over unchanged |
| `mcp-authorization` | Note: the resource half alone is `resource-access.ts`, `application-authorizations.ts` and `application-identity.ts`, and needs no email. Note: give key and database calls a time limit. Note: a shared count for each person works in the database too |
| `agent-actions` | Note: when the server keeps the history, store open calls and claim each result and decision by a conditional update; screen actions first, then the approval; a new question gives up what is open. Note: look at the abort signal after every wait |

## Findings about v10r itself, not changed here

`bun pattern-library/review/ex25/reproduce-findings.ts` shows those marked "Run".

| Where | Finding | Checked |
|---|---|---|
| `src/lib/server/ai/mcp-client/disclosure.ts`, `conformsToSchema` | One validator serves all schemas and remembers them by `$id`. Two schemas with the same `$id` are both judged by the first, so arguments can be refused or let through by the wrong one. Every such call still needs an approval | Run |
| `src/lib/server/ai/mcp-client/peer-tools.ts`, `listPeerTools` | The bound of 8 pages does not hold: the package reads all pages by itself, up to 64. A partner with 20 pages was read whole and not flagged. The bound of 64 tools holds | Run |
| `src/lib/server/auth/application-identity.ts`, `cleanName` | A name that an application gives itself keeps the line and paragraph separators U+2028 and U+2029, and the cut at 80 can halve a character | Run |
| `docs/blueprint/architecture/mcp-authorization.md`, "Quotas and worst case" | Says that rate limits refuse everyone when Redis is out. `docs/blueprint/abuse/rate-limits.md` and the code count on each instance instead | Read |
| `src/lib/server/auth/application-authorizations.ts` | After withdrawing and reconnecting, a token from before works again until it ends, at most 15 minutes. The same person has approved the same application again, so little is at stake | Read |

## Corrections made after seeing something

All concern `screen-actions`; the workers' modules were never changed.

- Before scoring, from the reports: opening an unknown document or closing a panel that does not exist may be answered in two ways, because the need leaves it open. The checks now use documents that exist and accept `unavailable`.
- After the first scoring: both workers failed one check, 17 of 18. A search for "plan a" also found "Garden plan", since the need says "contains the words". The author had meant the phrase. The title in the check was changed; then
  both passed 18. `trials.json` keeps both numbers.
- One check gained a line, because a planted fault (an outage of the database lets everybody in) went unnoticed. That was before the trials.

The check that `outside-tools` failed was kept, although the need alone does not ask for it: the workers were told that checks also come from what the pattern promises.

## Limits

Two workers for each need, all the same model, in a session that knows this repository's rules. Their commands were searched: none opened the repository, a check, an example, another worker's folder or project memory.
No human adopter, no real partner, assistant, language model or browser, no certificate of a real partner. Two servers are two modules on one PGlite connection, so races inside PostgreSQL were not tried. For `mcp-authorization` only the protected
service was tried; registration of clients, issuing tokens and the page where a person agrees stay assessed only. The author wrote needs, checks and examples. The checks are no security review.

## Run it

In an empty folder, with `<repo>` as the path of this repository:

```bash
printf '{"type":"module","private":true}' > package.json
printf '{"compilerOptions":{"target":"ES2024","module":"NodeNext","strict":true,"outDir":"dist","rootDir":"src","skipLibCheck":true,"types":["node"]},"include":["src"]}' > tsconfig.json
npm i typescript@6 @types/node@22 @electric-sql/pglite@0.3 @modelcontextprotocol/client@2.4.0 ajv@8 jose@6
mkdir src && cp <repo>/pattern-library/review/ex25/examples/outside-tools.ts src/index.ts
npx tsc && node <repo>/pattern-library/review/ex25/checks/outside-tools.mjs .
node <repo>/pattern-library/review/ex25/plant-faults.mjs .                         # all faults, about 6 minutes; add a need's name for one
```

In the repository: `bun pattern-library/review/ex25/reconcile.ts` writes `reconciliation.json` (add `summary` for the counts), and with the values of `.env.placeholder` in the environment
`bun pattern-library/review/ex25/reproduce-findings.ts` shows the findings. A new trial is set up as in [`../data-adoption`](../data-adoption/README.md#run-it).

## Assessed only

| Group | Records | Ids |
|---|---|---|
| foundations | 48 | `multi-client-core`, `rest-api-conventions`, `error-handling`, `state-management`, `deployment-target`, `testing-infrastructure`, `pattern-mcp`, `hosted-mcp`, `mcp-protocol-evolution`, `agentic-architecture`, `wasm-compute-kernel`, `external-service-runtime`, `architecture-engineering`, `navigation-structure`, `keyboard-shortcuts`, `modal-layer-stack`, `toasts`, `session-lifecycle-ui`, `loading-states`, `empty-states`, `page-header`, `command-palette`, `design-philosophy`, `explosive-discovery`, `latent-cards`, `read-aloud`, `tonal-elevation`, `fluid-styling`, `schema-validated-forms`, `validation-timing`, `multi-step-forms`, `auth-forms`, `translated-messages`, `locale-formatting`, `docs-nav-hubs`, `pattern-index`, `agent-experience`, `agent-skills`, `comment-free-codebase`, `data-movement-efficiency`, `data-computation-efficiency`, `scale-appropriate-architecture`, `dynamic-attributes`, `cost-efficient-design`, `static-delivery`, `bounded-address-space`, `resource-consumption-contract`, `bounded-observability` |
| integrity | 5 | `resource-anchor-integrity`, `self-expressive-refactoring`, `software-assurance`, `risk-proportionate-assurance`, `formal-verification` |
| data | 5 | `postgres-connection`, `graph-modeling`, `graph-traversal`, `dev-to-prod-schema-workflow`, `database-branch-refresh` |
| identity-safety | 7 | `passwordless-auth`, `oauth-sign-in`, `passkeys`, `admin-area`, `consent-cookies`, `resource-entitlement`, `resource-adaptive-architecture` |
| intelligence | 18 | `ai-surfaces`, `domain-lexicon`, `chatbot-session`, `chatbot-site-awareness`, `graph-rag`, `turn-trace`, `image-metadata-reader`, `toon-context-format`, `ai-deskbot`, `agent-harness-lens`, `mcp-app-provider`, `portable-experience`, `agent-to-agent`, `generative-ui`, `webmcp`, `ag-ui-endpoint`, `agent-observability`, `pim-sheet-transform` |
| features | 29 | `pageview-collector`, `consent-gated-sessions`, `user-journeys`, `analytics-rollups`, `notification-channels`, `notification-stream`, `notification-settings-matrix`, `web-app-manifest`, `pwa-update-flow`, `web-push`, `data-visualization`, `threlte-integration`, `model-viewer-customizer`, `product-connection-engine`, `asset-production-engine`, `asset-production-pipeline`, `agentic-parametric-modeling`, `adaptive-spatial-rendering`, `scroll-driven-spatial-transformation`, `blog-engine`, `comments`, `prerendered-docs-site`, `desk-spreadsheet-panel`, `desk-panel-menus`, `desk-ai-effects`, `desk-explorer`, `adaptive-feature-supply`, `data-meaning-efficiency`, `name-check` |
| velocity | 10 | `intent-preloading`, `intent-driven-execution`, `virtualized-rendering`, `screen-read-model`, `query-budget`, `critical-rendering-path`, `side-effect-free-components`, `asset-delivery-pipeline`, `compute-locality`, `scenario-harness` |

In part: `responsive-sidebar`, `design-tokens`, `markdown-pipeline`, `desk-mobile-chrome`.

Benchmark task: `translated-database-content`, `database-bootstrap-seed`, `ai-token-budget`, `debug-pairing`, `ai-cost-monitoring`, `funnels`, `notification-outbox`, `optimistic-mutation`, `no-waterfall-loading`, `source-of-truth-gate`, `evidence-status-dimensions`, `url-search-state`, `form-draft-recovery`, `ai-eval-regression-suite`.
