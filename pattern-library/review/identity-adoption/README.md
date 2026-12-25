# Can a stranger adopt the Identity & Safety patterns?

Trials of 25 December 2026 for issue #429, with the method of [`../data-adoption`](../data-adoption/README.md). Library revision `a9dac2c`.
No product surface reads this directory.

**Decision: yes for the 11 records tried, in a plain TypeScript project with local identities and without v10r's framework, login package or services.**
Five fresh workers, given only the cards and their links, each built a module that passes every hidden check, refusals and outages included. With a one-page guide five others
opened 21 library files instead of 38. Both rounds passed everything, so the guides made adoption cheaper, not more correct.
**What misleads is mostly not on the cards but in the code behind them:** a copy of v10r's approval, key change or address masking takes a fault along. The other nine records were assessed, not tried.

## All 20 records

`reconciliation.json` holds every record with its earlier review and the files its cited code pulls in without naming them. Earlier adoption results were the
reviewer's own: 13 read-throughs and 7 self-checks. None was independent, so nothing was repeated.

| Record | Now |
|---|---|
| `route-guards`, `grant-requests`, `audit-log` | Tried as one site. The issue asks for guarded routes and permission boundaries |
| `step-up-verification` | Tried. Rules that break without an error, and 261 files behind four |
| `encryption-key-ring` | Tried. A mistake loses secrets |
| `proof-of-work-captcha`, `honeypot`, `rate-limiting`, `bot-decision-audit` | Tried as one form: the library uses them together |
| `gdpr-data-rights`, `data-retention` | Tried as one service. The most uncited files, and cards that link folders |
| `passwordless-auth`, `oauth-sign-in`, `passkeys` | Assessed. Settings for the package `better-auth`; a trial needs a mail server, an outside provider or an authenticator |
| `ai-token-budget`, `resource-entitlement` | Assessed. Next candidates: both run locally |
| `consent-cookies` | Assessed. Needs a browser; 9 uncited files, so little friction expected |
| `debug-pairing`, `admin-area` | Assessed. Tied to v10r's own chat bot and admin pages |
| `resource-adaptive-architecture` | Assessed. An approach to a whole system, not a module |

## Method

1. `needs.md`, `checks/` and `examples/` were committed before the first trial (`9debfe5` on the branch). A blank project passes no check.
2. **Card only**: one new worker per need, a blank project (Node 22, TypeScript 6), and the kit and instructions of `../data-adoption`. Every read was logged.
3. The reports, compared with the code, became `guides/`, committed before the retry (`1e6d50e`).
4. **Card and guide**: five new workers, same needs, same blank project. Their instructions also named `GUIDE.md`.
5. The final checks ran three times on each of the 10 modules, with the same result every time.

People, secrets and sessions are made up and local; PostgreSQL runs inside the process (PGlite 0.3).

## Results

Card only → card and guide, one worker each. Lab values. Every reported gap is in `trials.json`.

| Need | Checks passed | Worked on try | Library files opened | KB read | Seconds | Tokens (thousand) |
|---|---|---|---|---|---|---|
| `guarded-site` | 20 → 20 of 20 | 2 → 1 | 7 → 4 | 78 → 25 | 219 → 186 | 136 → 122 |
| `step-up` | 19 → 19 of 19 | 1 → 1 | 5 → 1 | 85 → 5 | 212 → 187 | 129 → 110 |
| `key-rotation` | 12 → 12 of 12 | 1 → 1 | 6 → 3 | 22 → 15 | 141 → 132 | 113 → 108 |
| `public-form` | 14 → 14 of 14 | 1 → 1 | 12 → 8 | 37 → 25 | 259 → 298 | 149 → 135 |
| `data-rights` | 14 → 14 of 14 | 1 → 1 | 8 → 5 | 71 → 45 | 204 → 181 | 132 → 125 |

"KB read" leaves out the guide, 2 to 3 KB. "Worked on try" is the worker's own statement. Setup: `altcha-lib` for the form, nothing else at run time; the others installed `@electric-sql/pglite`
for its types and their own tests. With one worker per cell, seconds and tokens show a direction, not a size.

**Success and refusal.** The checks try each protected door without a session, with a session without the right and as another person; a right taken back; two decisions at once; a login that
leads off the site; the shared store refusing and never answering; one code or solution sent twice at the same moment to two servers; a secret saved during a key change; a file uploaded during an erasure.

**Do the checks notice a fault?** `plant-faults.mjs` puts 46 faults into the examples, one at a time. All are caught.

## Hidden prerequisites

| Record | Not on the card |
|---|---|
| `route-guards` | The return address has to be checked where it is used; `Origin` has to be checked where no framework does it; what a failing session store means |
| `grant-requests` | That decision, right and audit row belong in one transaction; that the approval has to check the age itself |
| `audit-log` | `src/lib/server/admin/audit.ts`, inside a linked folder. Its only doc does not mention the audit log |
| `step-up-verification` | That the second factor itself comes from `better-auth`; time limits for the store; how a proof ends at sign-out; that it should name the factor |
| `encryption-key-ring` | That a sealed text is not bound to its row |
| `proof-of-work-captcha` | How to use `altcha-lib` without the widget and the SvelteKit adapter; that `counter` bounds the time to solve |
| `honeypot` | How to sign the time of the start |
| `rate-limiting` | `src/lib/server/abuse/ip-bucket.ts`, one key per IPv6 network, named only through its test |
| `gdpr-data-rights` | The order of an erasure in full; the files `mutations.ts` and `report.ts`, inside a linked folder; rows the law tells you to keep |
| `data-retention` | The files `schedule.ts` and `coverage.ts`, inside a linked folder; that the gate reads schema files, not the live database |

## Proposed card changes for #445

| Record | Change |
|---|---|
| `route-guards` | Note: check `returnTo` against your own origin after sign-in, not only when writing it; a session store that fails means signed out; without a framework compare `Origin` on every change |
| `grant-requests` | Note: v10r commits decision, right and audit row one after another; use one transaction, and let the deciding `UPDATE` check the age |
| `audit-log` | Code: add `src/lib/server/admin/audit.ts`, "`recordAuditEvent` takes the transaction". Replace the doc, or write the missing section |
| `step-up-verification` | Summary: "the freshness gate; the factor comes from Better Auth". Correct "gated actions refuse without it": accounts without a factor pass, and so does development without Redis. Correct "with the store unavailable the gate reads only this instance's copy": the copy also counts while the store works. Note: name the factor in the proof, limit store calls in time, end a proof by a mark. Judge whether `email-delivery` is really needed |
| `encryption-key-ring` | Avoid when, or note: an envelope opens in any row; bind it with additional authenticated data. Note: repeat the sweep until nothing is left; move bytes |
| `proof-of-work-captcha` | Note: works without the widget through `createChallenge`, `solveChallenge` and `verifySolution`. Correct "the library does not in random mode": true for 2.0.3, which v10r installs, no longer for 2.10.0 |
| `honeypot` | Note: put the start time into the captcha's signed data |
| `rate-limiting` | Code: add `src/lib/server/abuse/ip-bucket.ts`. Note: count in the process as well when the store is slow |
| `bot-decision-audit` | None. The card already says that a line is written only where a caller logs it |
| `gdpr-data-rights` | Code: name `mutations.ts` and `report.ts`. Note: list, delete outside copies, lock the account and look again, account last; keep and unlink what the law requires |
| `data-retention` | Code: name `schedule.ts` and `coverage.ts`. Note: a cascade ends a row only when the key is mandatory and the parent ends |

## Findings about v10r itself, not changed here

They lie outside this directory; most are in protected paths. `bun pattern-library/review/identity-adoption/reproduce-findings.ts` shows those marked "Run".

| Where | Finding | Checked |
|---|---|---|
| `src/lib/server/auth/grant-requests.ts`, `approveRequest` | Three separate commits. When the audit row fails, the right exists without a record; when the right fails, the request stays "approved" without it and cannot be approved again. Fixed since (#507): the script now prints no right and a pending request | Run |
| the same | Approves a request older than 14 days until the nightly job has expired it. Fixed since (#508): the script now prints `rejected` | Run |
| `src/lib/server/security/aes-gcm.ts` | An envelope copied to another row opens there: someone who can write to the table can swap credentials. Fixed since (#509): the script now prints `refused` | Run |
| the same, `resealEnvelope` | Drops a leading byte order mark, so the key change alters such a secret. Fixed since (#510): the script now prints the same length twice | Run |
| `src/lib/server/privacy/report.ts`, `maskIp` | An IPv4-mapped address shows nothing useful; a word that is no address comes out whole. Fixed since (#512): the script now prints both masked | Run |
| `src/lib/server/abuse/ip-bucket.ts` | An IPv4-mapped address in hexadecimal lands in one bucket with every other. Matters only where the platform hands addresses over like that | Run |
| `src/lib/server/retention/coverage.gate.test.ts` | Accepts a cascade over a column that may be null. Four tables pass only that way: `feedback.feedback`, `auth.device_sign_in`, `auth.oauth_client`, `showcase.cross_device_challenge`. Other code deletes sign-in rows, challenges and, when an admin asks, closed feedback; the gate does not know that. Fixed since (#513): the gate counts a cascade only when every row has the parent | Run |
| Second factor (`better-auth` 1.7.28) | Keeps no used time step, so a code can work twice within its window; RFC 6238 forbids it. Fixed since (#511) | Read |
| `src/lib/server/auth/step-up.ts` | No time limit for a store that never answers, and nothing ends a proof at sign-out. Harmless while the session itself ends, as it does in v10r | Read |
| `docs/blueprint/security/key-ring.md`, "Why compare-and-swap" | Says a row that was saved meanwhile is on the current key. A server with the old setting may have saved it | Read |
| `docs/blueprint/auth.md` | Calls the return address `redirect`; the code calls it `returnTo` | Read |

## Corrections made after seeing results

- A card-only worker bound its proof to the factor. The **author's own example** did not: a proof survived removing the factor and setting up a new one. The example was corrected, and a check and a planted fault were added.
- Another worker refused `/a/..//host` as a return address. It joined the list of addresses the check tries; the example already refused it.
- Both changes came before the retry. The modules of both rounds pass them.
- After the retry each guide got one paragraph, marked as such, and the examples got distinct function names. The paragraphs were not tried again.

## Limits

One need and one worker per cell, all the same kind of AI agent as the author, in a session that knows this repository's rules. They were told not to open the project's notes;
their commands were searched, and none opened the repository, an example, the notes or another trial. No human adopter, one Linux machine. Two servers are two modules on one PGlite connection, which runs transactions one after
another, so races inside PostgreSQL were not tried. `solve` ran in a real browser only in one worker's own test. The kit lacked the browser helper that its instructions name; both form workers noticed.
The checks cover what a need states, not everything a record claims, and they are no security review.

## Run it

In an empty folder, with `<repo>` as the path of this repository:

```bash
printf '{"type":"module","private":true}' > package.json
printf '{"compilerOptions":{"target":"ES2024","module":"NodeNext","strict":true,"outDir":"dist","rootDir":"src","skipLibCheck":true,"types":["node"]},"include":["src"]}' > tsconfig.json
npm i typescript@6 @types/node@22 @electric-sql/pglite@0.3 altcha-lib@2.0.0
mkdir src && cp <repo>/pattern-library/review/identity-adoption/examples/step-up.ts src/index.ts
npx tsc && node <repo>/pattern-library/review/identity-adoption/checks/step-up.mjs .
node <repo>/pattern-library/review/identity-adoption/plant-faults.mjs .            # all faults, several minutes; add a need's name for one
```

In the repository, with the values of `.env.placeholder` in the environment:

```bash
bun pattern-library/review/identity-adoption/reproduce-findings.ts
bun pattern-library/review/identity-adoption/reconcile.ts                          # reconciliation.json
```

A new trial is set up as in [`../data-adoption`](../data-adoption/README.md#run-it).

## Sources

- [RFC 6238, section 5.2](https://datatracker.ietf.org/doc/rfc6238): "The verifier MUST NOT accept the second attempt of the OTP after the successful validation has been issued for the first OTP". So a check sends one code twice, also to two servers at once.
- [OWASP Authorization Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html): "Permission should be validated correctly on every request". So the checks take a right back and try every protected door again.
