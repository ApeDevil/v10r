# Guards, granted rights and the record of both: adoption guide

For `route-guards`, `grant-requests` and `audit-log`. No package is needed beyond your database.

**Core files**

| File | Take |
|---|---|
| `src/lib/server/http/guards.ts` | Which refusal goes where: 303 for a page, 401/403 for JSON, 404 for what a person may not know about |
| `src/lib/server/auth/grant-requests.ts` | One open request per person, decided by a conditional `UPDATE`. Not its commits, see 5 |
| `src/lib/server/admin/audit.ts` | `recordAuditEvent` takes the transaction it belongs to. The card links only the folder |
| `src/lib/server/db/supplements.sql` | The trigger that refuses changes to a written row. It lets deletion through, for retention |

`docs/blueprint/admin/README.md` says nothing about the audit log, and `docs/blueprint/auth.md` calls the return address `redirect`; the code calls it `returnTo`.

**Must hold**

1. One table of routes, each with the right it needs. The guard runs before the handler; an address without an entry is refused, never open by accident.
2. Read rights from the database at each request. Then a right taken back is gone at once and nobody has to be signed out for it.
3. A session store that fails or does not answer means "not signed in". Public pages still work.
4. Check `returnTo` where it is **used**, after sign-in, not only where it is written: parse it against your own origin, compare origins, and build the answer from the
   parsed path alone. `//host`, `/\host` and a path that only becomes `//host` once dots are resolved all leave the site.
5. Decision, right and audit row go into **one transaction**. v10r commits them one after another: a failure in between leaves an approved request without its right,
   or a right without its row.
6. The `UPDATE` that decides also checks the age of the request. A nightly job that expires requests is only cleaning; until it has run, v10r approves an overdue request.
   A new request first retires the person's own overdue one, or the unique index refuses it.
7. Deciding who won is the database's work: `update … where state = 'open' … returning`. No row back means somebody else decided, or the id is unknown; ask which.
8. A framework may check `Origin` for forms on its own. Without one, compare it with your origin on every request that changes something, JSON included.
9. Someone else's record and one that does not exist get the same answer, text included. Put the owner into the `where`, do not compare afterwards.

Added after the retry: signing out while the session store is down leaves a token that works again later. Note its hash in the database, or answer with an error, and say which.

Only for v10r: ending all sessions on a change of rights, notifications, CSV export, triggers that name the actor.
