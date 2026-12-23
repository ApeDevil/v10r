# Provider governance

What the providers behind `v10r` offer to keep spending, automated traffic and processor paperwork
under control, what this account actually has switched on, and the smallest set of settings the
owner should choose. An assessment, not a change: nothing here was enabled, raised, deleted or
bought, and no credential was read. Written 2026-12-12 for #207 (program #195).

Two kinds of statement appear below and are kept apart:

- **Provider states**: what the provider's current documentation says is available, with its date.
  Providers change features and prices; check again before acting on one.
- **Account shows**: what a read-only call against this account returned on 2026-12-12. Where no
  read-only call could see a setting, it says **unknown** and names who can see it.

The rules this page serves are in [cost-safety.md](./cost-safety.md); the release procedure is in
[production-acceptance.md](./production-acceptance.md). Neither is repeated here.

## 1. What the account shows

| Item | Account shows (2026-12-12) |
|---|---|
| Vercel team | one team, Pro (the plan fee is billed as `Pro`, 1/30 of $20 per charge day); billing period 25 Nov → 25 Dec |
| Projects in the team | `v10r`, `densho`, `dispersal`, `lynxware`, `lynxware-v3`: all billed in one period |
| Production | `v10r` serves `dpl_3DeHDJ2LDUcwvL28oxfzPV6CBDCD` (bc1a5fc), READY, created 2026-12-12 13:21 UTC |
| Firewall | no custom configuration (`configured: false`): no custom rule, and the Bot Protection and AI Bots managed rulesets are at their default, which is off |
| Attack Mode | **unknown**: the firewall API does not report it; dashboard only |
| Spend Management budgets | **unknown**: no read-only tool reaches them; `vercel billing budgets` or the dashboard, Owner or Billing role |
| Spend watchdog | **unknown** whether scheduled on maki; the repository version reports one project and never pauses (#297) |
| Deployments kept | 42 for `v10r` (40 READY, 2 BLOCKED), the oldest from 2026-11-19; every READY one is a rollback candidate |
| Storage billed (charge day 10 → 11 Dec) | Deployment Storage $0.0305 for the team (per-project split not in the returned sample); Function Storage $0.0219 for the team, of it `v10r` 4.23 GB = $0.0141 |
| Vercel Web Analytics | on for `v10r`: 27 events billed that day ($0.0008) |
| AI Gateway | not used: no `@ai-sdk/gateway` or gateway key in the code |
| Neon | project `v10r` on the free plan (`free_v3`), `aws-eu-central-1`; 161,198 compute-seconds (≈ 44.8 CU-h) from 1 to 12 December; scale to zero at the default |
| Upstash | database `v10r` on the free plan, primary `eu-central-1`, 500,000 requests and 500 MB bandwidth a month |

Neon Free and Upstash Free stop at their quota instead of billing: they are an availability risk,
not a spending one. The spending risk is Vercel Pro, which has no hard cap.

Storage at that day's rate is about $1.60 a month for the whole team (deployment and function
storage together). It is billed whether a project is paused or not.

## 2. Spend Management and pausing

**Provider states** ([spend management](https://vercel.com/docs/spend-management), updated
2026-09-18; [managing projects](https://vercel.com/docs/projects/managing-projects), updated
2026-08-11):

- Pro and Enterprise only; Owner or Billing role.
- Budgets per team, project, product or organization. Only team and project budgets can pause,
  and pausing is a per-budget switch (an older changelog's "pauses by default" is superseded).
- A **team** budget counts only metered usage beyond the Pro monthly credit. A **project** or
  **product** budget counts usage before the credit, from the first cent.
- Spend is checked "every few minutes"; notifications, the webhook and the pause can come several
  minutes after the budget is reached. The bill can overshoot; set the amount below the real limit.
- Notifications at 50, 75 and 100 %; a signed `budget.reached` webhook per budget.
- A pause stops production serving (503 `DEPLOYMENT_PAUSED`) and blocks new deployments and builds.
  It does **not** stop storage (deployment and function storage), existing preview deployments,
  AI Gateway key usage, seats, integrations or add-ons.
- Resuming is a person's act (dashboard or API); raising a budget does not resume. Production comes
  back within minutes without a redeploy; deployments blocked during the pause are not built.

**Assessment.** A team budget with pause pauses all five projects, including ones unrelated to
`v10r`. A project budget on `v10r` pauses only it, but counts usage the credit would have covered,
so its amount must sit above the project's normal month. Why the $1 budget of 3 December did not
pause is still not known ([cost-safety.md](./cost-safety.md#what-happened-december-2026)); its
present state is unknown (§1).

## 3. Deployment storage and retention

**Provider states** ([storage changelog](https://vercel.com/changelog/deployment-storage-pricing-expands-to-existing-teams),
9 Oct 2026; [deployment retention](https://vercel.com/docs/deployment-retention), updated
2026-09-16):

- Deployment Storage is billed to Pro teams at $0.10 per GB-month.
- Pro retention defaults to 30 days for canceled, errored, pre-production and production
  deployments, from 23 October 2026 unless a team opted out.
- Always kept: the last 10 deployments, the last 20 READY production deployments, the last 20 READY
  other deployments, and any deployment holding a production alias.
- A deleted deployment can be restored for 30 days (Settings → Security → Recently Deleted).

**Assessment (2026-12-12).** The account matches the default: nothing older than 2026-11-19
remains. `vr dp` rebuilds any `main` commit, and the last 20 READY production deployments stay
instantly promotable. Leave the default.

**Revised 2026-12-20 (#318, #327).** Not "cents" at the program's $0.05-a-day line: ~1.6 uploads a
day kept ~50 deployments, and storage plus builds ran 1.1–1.4× that line. Cadence, not the
retention setting, sets the floor (the 20 releases the platform keeps). Owner decision: keep
retention and rollback as they are, release in two weekly windows with an urgent path and skip
checks ([shipping.md → Release cadence](./shipping.md#release-cadence)), and defer alternate build
infrastructure (the Basic machine trial). Modeled: 0.39–0.52× the line a day; not yet measured.

## 4. Automated traffic

### What the platform offers

**Provider states** ([bot management](https://vercel.com/docs/bot-management) and
[managed rulesets](https://vercel.com/docs/vercel-firewall/vercel-waf/managed-rulesets), updated
2026-09-10; [WAF usage and pricing](https://vercel.com/docs/vercel-firewall/vercel-waf/usage-and-pricing),
updated 2026-06-16; [Attack Mode](https://vercel.com/docs/vercel-firewall/attack-mode), updated
2026-08-11; [BotID](https://vercel.com/docs/botid), updated 2026-06-16):

| Feature | Plans | Price | What it does |
|---|---|---|---|
| Bot Protection managed ruleset | all | no price listed; challenged or denied traffic incurs no CDN Requests or Fast Data Transfer | Log or Challenge non-browser traffic; verified bots are exempt; off by default |
| AI Bots managed ruleset | all | no price listed | Log or Deny AI crawlers and AI assistants, separately |
| Attack Mode | all | free, unlimited | challenges all traffic for 1, 6 or 24 h; known bots, functions and crons pass |
| Custom rules | all (Pro: 40 per project) | free | match and deny, challenge, bypass, redirect |
| WAF rate limiting | all (Pro: usage-based) | regional price, not stated per request | counts every matching request |
| BotID Basic | all | free | client `initBotId` plus server `checkBotId()` per protected endpoint |
| BotID Deep Analysis | Pro, Enterprise | $1 per 1,000 `checkBotId()` calls (the free period ended 15 Jan 2026) | Kasada analysis after Basic passes |
| Priority project (bot name/category conditions) | Pro, Enterprise | $200 per project per month | richer bot conditions and headers |

A verified bot is one in Vercel's directory, checked by published IP ranges, reverse DNS or
Web Bot Auth signatures (added 12 Aug 2025). Being verified lets a bot through Bot Protection and
Attack Mode without a challenge. It does not make its traffic cheap: a verified crawler still runs
whatever function it reaches.

### The trust boundary of a signature

[RFC 9421](https://www.rfc-editor.org/rfc/rfc9421) (Proposed Standard, Feb 2024) gives integrity
and authenticity of the signed message components and leaves trust in the key to the verifier.
The Web Bot Auth protocol
([draft-ietf-webbotauth-httpsig-protocol-01](https://datatracker.ietf.org/doc/draft-ietf-webbotauth-httpsig-protocol/),
29 Oct 2026, an Internet-Draft, not an RFC) adds the `Signature-Agent` header and a key directory
at a well-known URI. In its own words, a valid signature "proves that a holder of a key that URL
publishes signed the covered message"; it "says nothing about who operates the Agent, whether the
Agent is benign, or whether the request is authorized", and a signed request can be replayed until
the signature expires. Vercel's changelog phrase "proves the authenticity of the traffic" is broader
than the draft's claim.

Therefore, in this repository:

- A verified identity (IP range, reverse DNS or signature) is provenance, never a grant. It may lift
  a challenge; it never raises a spend allowance or admits a paid operation.
- The code already follows this. `resolveCaller` (`#lib/server/entitlement/caller.ts`) uses a
  self-declared crawler user agent only to **narrow** a caller to `crawler`, which is refused model
  inference; nothing becomes `registered` or `entitled` by what it says it is. The IP-range verdict
  (`#lib/server/analytics/bot-verification.ts`) feeds the crawler record and nothing else.
- What bounds a crawler's cost stays in the application and the build: files for public pages, the
  crawlable address, the render budget. A platform challenge is the first line for unverified
  scrapers, not the bound.

### Assessment

- **Bot Protection**: the one platform control cost-safety §6 and §11.4 already call for, and it is
  off. It challenges non-browser clients that are not verified, which includes MCP clients, agents
  reading Markdown or `llms.txt`, and `curl`. Switching it straight to Challenge would put a wall in
  front of agent discovery that the program forbids. Run it on **Log** first, read which paths and
  clients it would have challenged, then decide on **Challenge** with free bypass rules for the agent
  surfaces (`/api/mcp`, `/api/a2a`, `/llms.txt`, the Markdown layer) that must stay open.
- **AI Bots ruleset**: leave on Allow. AI crawlers and assistants are wanted.
- **Attack Mode**: keep it as the incident switch; it is free. Turning it on is the owner's call
  during an incident, not a standing setting, because it challenges people too.
- **BotID**: not needed. Its paid tier bills per check, its free tier needs client code on every
  protected form, and the expensive endpoints already have entitlement, ALTCHA and allowances.
- **WAF rate limiting** and **Priority projects**: no. Both are metered or paid, and cost-safety §6
  already rules out per-request billed limiting.

## 5. Processor paperwork (D7)

From [privacy-semantics-assessment.md](../../blueprint/analytics/privacy-semantics-assessment.md)
D7. What the providers' own documents state; not a legal opinion.

| | Vercel | Neon | Upstash |
|---|---|---|---|
| Document | [DPA](https://vercel.com/legal/dpa), updated 2026-03-17, effective 2026-03-31 | [Product schedule](https://neon.com/platform-terms) under the Databricks Master Cloud Services Agreement, updated 2026-10-14 | [DPA](https://upstash.com/trust/dpa.pdf), April 2025 |
| How it applies | part of the agreement; covers **Pro** and Enterprise (Hobby not confirmed) | accepted by using the service; contracting party Databricks, Inc. | incorporated into the [Terms of Service](https://upstash.com/trust/terms.pdf); plans not named |
| EU → US transfer | EU-U.S. DPF certified ([KB](https://vercel.com/kb/guide/is-vercel-certified-under-dpf), 2026-09-08); SCCs; UK mechanism named differently in KB (Addendum) and DPA (IDTA) | relies on the DPF ([blog](https://neon.com/blog/gdpr-compliance-and-neon), 2025); SCC modules not read | Upstash, Inc. DPF; SCC Modules 2 and 3, Irish law; UK Addendum |
| Where data is processed | primary facilities in the US; our functions run in `fra1` | our project in `aws-eu-central-1` | our database in `eu-central-1`; DPA allows global processing |
| Subprocessor notices | list at security.vercel.com; notice only after subscribing by e-mail to privacy@vercel.com; 5 days to object | Databricks subprocessor page plus Grafana Labs (US); notice mechanism not read | list at trust.upstash.com; notice only after registering there; 5 days to object |

Not verified here: the Neon DPA text itself, the DPF list entries at dataprivacyframework.gov, and
whether the Neon schedule covers the free plan. Those are the owner's checks.

## 6. Recommendations and owner actions

Smallest adequate configuration, in order. Every step is the owner's, in the provider's console;
none was done here.

| # | Action | Why | Risk |
|---|---|---|---|
| 1 | Read the current budgets (`vercel billing budgets`) and record whether a team or project budget exists, its amount and whether pause is on | the one control whose state is unknown (§1) | none (read only) |
| 2 | Set a **project** budget on `v10r` with pause and the webhook, at an amount above its normal metered month; keep a **team** budget without pause for notifications | pauses only `v10r`; the team budget still warns for the other projects | the project budget counts usage the credit covers, so too low an amount pauses a normal month; minutes of delay and overshoot remain |
| 3 | Keep the watchdog as the second line and confirm it runs on maki (cost-safety §11.3) | Spend Management failed once and reacts in minutes | the watchdog only reports (#297) |
| 4 | Switch the Bot Protection managed ruleset to **Log**; after a week of logs, decide on **Challenge** with bypass rules for agent surfaces | first line against unverified scrapers at no listed price; challenged requests are not billed as CDN traffic | Challenge without bypasses blocks MCP clients and unverified agents |
| 5 | Leave AI Bots on Allow; keep Attack Mode for incidents | crawlers are wanted; Attack Mode is free | Attack Mode challenges people too |
| 6 | Leave retention at the 30-day default, delete nothing, release in the two weekly windows (§3) | rollback covered by 20 READY releases and `vr dp`; cadence sets the storage floor | one Instant Rollback reverts a whole window |
| 7 | Subscribe to subprocessor notices (Vercel by e-mail, Upstash at trust.upstash.com) and keep dated copies of the three DPAs | the 5-day objection windows run only for subscribers | none |
| 8 | Check the DPF entries for Vercel Inc. and Upstash, Inc., and whether Neon's terms cover the free plan | D7 cannot be closed from the code | a lapsed entry would leave SCCs as the mechanism |
| 9 | Decide, within #197, whether Vercel Web Analytics stays on | it is on and billed (tiny), while cost-safety §1 lists it as off | a duplicated analytics lane and a processor disclosure |

Not recommended: BotID Deep Analysis, WAF rate limiting, a Priority project, an AI Gateway budget
(nothing uses the gateway), opting out of retention, or moving Neon or Upstash off their free plans.
