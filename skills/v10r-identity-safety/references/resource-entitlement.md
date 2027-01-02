# Resource Entitlement

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** principle — apply it to the work; it builds nothing and is never a step to build first

**Category:** Anti-Abuse · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · 0/5 invariants verified, 5 partial · **Risk:** medium — allocation decides who is refused; any refusal of a class that has access today is an owner decision, crawlers on paid compute excepted

Cost-Efficient Design read for who may spend a scarce resource. Public knowledge is a file for every caller, crawlers included; only work that costs per request (a model call, a personal render, a dynamic render) is admitted per caller class, resolved from what the server validated, under bounds declared once per operation and class. Identity, entitlement, analytics consent and cost are four questions answered apart: an account is never consent and never a promise of unlimited spend.

**When to use:** Read before adding an operation that spends paid or free-tier compute, model tokens or a shared pool per request, before putting anything behind an account, and before giving a class of caller more or less than it has.

**Capabilities:** caller class from validated identity · allowance per operation and class · refusal before spend · consent kept apart

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/resource-entitlement)

## Avoid when

- The operation is the same for every caller and can be a file: deliver it as a file and decide nothing per caller
- The bound needed is per address only and no caller class differs: a rate limit alone is enough

## Alternatives

- **A login wall over the whole site** — prefer when nothing public is meant to be read, which here is never the case
- **A rate limit per address** — prefer when every caller deserves the same allowance and only bursts need a bound
- **Cryptographically identified bots (IETF Web Bot Auth, an Internet-Draft in 2026)** — prefer when a named crawler must be given more, not less: a declared user agent can be forged, so it may only ever lower an allowance

## Docs

- `docs/blueprint/abuse/resource-entitlement.md` — The caller classes, the allocation table and why each row is what it is ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/abuse/resource-entitlement.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/abuse/resource-entitlement.md))
- `docs/foundation/cost-efficient-design.md#resource-entitlement-and-data-meaning` — The lens beside data meaning, the before and after of program #163 and its trade-offs ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/foundation/cost-efficient-design.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/foundation/cost-efficient-design.md))

## Code

- `src/lib/server/entitlement/resource-allowances.ts` — RESOURCE_ALLOWANCES: one allowance per operation and caller class, each bound naming its enforcing code ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/entitlement/resource-allowances.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/entitlement/resource-allowances.ts))
- `src/lib/server/entitlement/caller.ts` — resolveCaller: the class from a validated session and a declared user agent, falling back to public ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/entitlement/caller.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/entitlement/caller.ts))
- `src/lib/server/entitlement/admission.ts` — admitOperation: walks the bounds in order and stops at the first refusal ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/entitlement/admission.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/entitlement/admission.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/server/entitlement/caller.test.ts` (1 selected test group) — partially verifies (passed, current) · covers validated-class (partly) · claims: A validated session resolves to an account class; a user without a session, a session naming another user and an empty user agent resolve to public; a self-declared crawler without an account resolves to crawler. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/entitlement/caller.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/entitlement/caller.test.ts))
- unit-test `src/lib/server/entitlement/resource-allowances.test.ts` (1 selected test group) — partially verifies (passed, current) · covers allowance-per-class (partly), reading-stays-open (partly), consent-apart (partly) · claims: Every operation has an allowance for every caller class, public reading is open to all of them, and the entitlement domain reads nothing about analytics consent. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/entitlement/resource-allowances.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/entitlement/resource-allowances.test.ts))
- unit-test `src/lib/server/entitlement/admission.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers refused-before-spend (partly), reading-stays-open (partly) · claims: A crawler is refused before any count is spent, an exhausted address is refused with a retry time without spending a shared slot, and registered callers keep running when the public class is exhausted. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/entitlement/admission.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/entitlement/admission.test.ts))

## Proof

- [`/showcases/allowances`](https://www.v10r.dev/showcases/allowances) — Invented allowances of a service in the tab: what is included, used and left, and a question before each use

## Invariants

- `reading-stays-open` [partially verified] Public pages, documents and Markdown for agents are delivered to every caller class, crawlers included; no entitlement, account or consent decides who may read them.
- `validated-class` [partially verified] A caller's class comes only from what the server established for the request: a validated session for an account, a declared user agent for a crawler. Anything short of a validated session gets the public allowance, never an error and never more.
- `allowance-per-class` [partially verified] Every operation that spends a scarce resource declares an allowance for every caller class, and every bound in it names the code that enforces it; an operation without cost evidence gets no row.
- `refused-before-spend` [partially verified] Bounds are checked in order and the first refusal stops the walk: a refused caller spends no slot of a shared pool and no metered unit.
- `consent-apart` [partially verified] An allowance never depends on analytics consent, and declining analytics never removes one.

## Emulation notes

- Measure first: list the operations that cost an origin run and depend on who asks (a census per operation), and give a row only to those. Everything else should be the same file for everyone.
- Keep one table of allowances, operation by caller class, and reuse the constants the enforcing code already reads; a test that every bound names an existing file keeps the table from describing limits nobody enforces.
- Resolve the class without I/O from what the server already validated: here 0.3 µs for a browser and 0.6 µs for a crawler. A forged or expired cookie lands on the public allowance, never on an error page.
- Refuse self-declared crawlers on paid compute and nothing else: they lose no content, only the live run, and the pool people without an account share is no longer theirs to spend.
- Give an account its own pool, not a bigger one, and keep consent out of the domain entirely: a test that its source never mentions consent is cheaper than a review.

## Relationships

**Specializes (its invariants hold here; it is never built twice)**

- [Cost-Efficient Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/cost-efficient-design.md) — The seven questions read for who spends a resource per unit: it keeps the principle's model, order and contracts and adds the allocation by caller class.

**References (context only, never a step)**

- [Static delivery](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/static-delivery.md) — What stays open: a page that is the same for every caller is a file, and no entitlement decides who reads it.
- [Rate limiting](rate-limiting.md) — The bounds per address and per class the admission walks; a limiter that still counts when its store is gone.
- [AI daily token budget](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/ai-token-budget.md) — The pool an admitted model call is charged to: the account's own, or the one people without an account share.
- [Data Meaning Efficiency](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/data-meaning-efficiency.md) — The other half of the program: who may spend is decided apart from what is measured, and neither reads the other.
- [Consent-gated sessions](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/consent-gated-sessions.md) — Analytics consent is its own question; declining it never removes an allowance.
- [Resource-consumption contract](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/resource-consumption-contract.md) — Each bound in the table names the code that enforces it, as a contract names its gate.
- [Scale-Appropriate Architecture](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/scale-appropriate-architecture.md) — The allocation keeps the binding limits of the scale model (function runs, free-tier quotas) for the work that needs them.

**Applies (principles to review the work against)**

- [Secure by Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/secure-by-design.md) — Records that add a connection, a secret, an endpoint or stored personal data answer its seven questions in order, and write down an answer that does not hold.

**Assumes (platform conventions in scope)**

- [Multi-client core](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/multi-client-core.md) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).

**Referenced by**

- [Resource-Adaptive Architecture](resource-adaptive-architecture.md)
- [Data Meaning Efficiency](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/data-meaning-efficiency.md)
- [Cost-Efficient Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/cost-efficient-design.md)
- [Consented remote run](consented-remote-run.md)


---

_Machine-readable record: `resource-entitlement` in `pattern-library/registry.json`._
