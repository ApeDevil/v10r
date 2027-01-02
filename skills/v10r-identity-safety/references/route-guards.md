# Route guards & per-route authorization

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** pattern — build it in the target project

**Category:** Identity & Access · **Tier:** deep · **Maturity (derived):** proven (health: 1 unverified-showcase) · 5/5 invariants verified · **Risk:** low — application-level authorization logic, no external calls

Server-side guard functions that check a user's capability grants or admin status before allowing access to a route or API endpoint.

**When to use:** Use on any route or endpoint that must restrict access beyond plain authentication: admin pages answer 404 to non-admins, JSON endpoints answer 401 or 403.

**Capabilities:** authorization guards

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/route-guards)

**Needs:** conditional relational-db (when a write must not outlive the right: the right is then a row, locked in the write's own transaction)

## Avoid when

- A layout load is the only guard: it runs before neither endpoints nor form actions, so guard each of those itself
- The return address is checked only when written: check it against your own origin again after sign-in, or it is an open redirect
- The guard's answer is reused for a write that must not outlive the right: check again under a lock, inside the write's own transaction

## Alternatives

- **Row-level security in the database** — prefer when several programs read the same tables and all must obey the same rule

## Docs

- `docs/blueprint/auth.md` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/auth.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/auth.md))

## Code

- `src/lib/server/http/guards.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/guards.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/guards.ts))
- `src/lib/server/security/authz-coverage.gate.test.ts` — The test that lists every door ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/security/authz-coverage.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/security/authz-coverage.gate.test.ts))
- `src/lib/server/granted-write.ts` — writeWhileGranted: holds a stored right until the write commits. No route uses it yet ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/granted-write.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/granted-write.ts))
- `src/lib/server/granted-write.postgres.test.ts` — Both commit orders on real PostgreSQL. Run by hand: bun run test:postgres ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/granted-write.postgres.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/granted-write.postgres.test.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- db-test `src/lib/server/auth/authorization-boundary.pglite.test.ts` (2 selected test groups) — verifies (passed, current) · covers revoked-is-out · claims: Protected handlers refuse a session without the right, and a revoked one also with Redis down. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/authorization-boundary.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/authorization-boundary.pglite.test.ts))
- unit-test `src/lib/server/http/guards.test.ts` — verifies (passed, current) · covers refusal-fits-the-door, not-yours-is-missing, no-list-no-admin · claims: Each guard refuses a missing user and a user without the right: pages redirect or answer 404, JSON guards answer 401 or 403; an unset admin list admits no one. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/guards.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/guards.test.ts))
- unit-test `src/lib/server/security/authz-coverage.gate.test.ts` — verifies (passed, current) · covers every-door-names-a-guard · claims: Every endpoint method and every file with form actions names a guard or is allow-listed with a reason. It proves a guard is mentioned, not that it is reached. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/security/authz-coverage.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/security/authz-coverage.gate.test.ts))
- db-test `src/lib/server/test/same-decision.pglite.test.ts` — supports claims only (passed, current; covers no invariant) · claims: A form action and an endpoint around one revocation give the same answer, and a refusal stores and announces nothing. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/test/same-decision.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/test/same-decision.pglite.test.ts))
- db-test `src/lib/server/test/planted-faults.pglite.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: Seven faulty entry points are noticed, two correct ones raise no alarm. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/test/planted-faults.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/test/planted-faults.pglite.test.ts))

## Proof

- [`/showcases/auth/authz`](https://www.v10r.dev/showcases/auth/authz)

## Invariants

- `refusal-fits-the-door` [verified] A page guard redirects to sign-in or answers 404; an endpoint guard returns 401 or 403 and never throws.
- `not-yours-is-missing` [verified] A record that belongs to someone else answers like one that does not exist.
- `no-list-no-admin` [verified] With the list of administrators unset nobody is one, and an id counts only as a whole.
- `revoked-is-out` [verified] A revoked session or grant is refused on the next request, also while the shared store is down.
- `every-door-names-a-guard` [verified] Every endpoint and form action names a guard or stands on a list with a reason.

## Emulation notes

- Return the checked user from the guard and use that value. The type then proves that the check ran.
- Put the owner into the query itself (where id and owner match). A check after the read is one forgotten line away from a leak.
- Give administrators by an immutable id, not by email address: an address can be claimed again.
- A test that lists every route file and looks for a guard finds the new endpoint nobody protected. Start it with a list of reasons, not of file names.
- A right can be revoked after the guard read it, and the write still lands. Select the row that holds it with FOR SHARE and write in the same transaction (read committed). FOR KEY SHARE is too weak: a revocation changes no key column. Rights from configuration have no row to lock.
- Let one function decide and write; actions and endpoints only translate its answer. Test them all around one revocation and compare what is left: rows with their owner, messages with their number. Keep a second holder of the right, or a check that forgets whose right it is passes.

## Relationships

**Applies (principles to review the work against)**

- [Secure by Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/secure-by-design.md) — Records that add a connection, a secret, an endpoint or stored personal data answer its seven questions in order, and write down an answer that does not hold.

**Assumes (platform conventions in scope)**

- [Multi-client core](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/multi-client-core.md) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).

**Built on by**

- [Admin area, guards & data-table pattern](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/admin-area.md)
- [Comments](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/comments.md)
- [Tribe](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/tribe.md)

**Referenced by**

- [Age gate](age-gate.md)
- [Secure by Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/secure-by-design.md)


---

_Machine-readable record: `route-guards` in `pattern-library/registry.json`._
