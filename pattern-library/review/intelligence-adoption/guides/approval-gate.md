# A person decides before a model changes data: adoption guide

Package: any PostgreSQL client; `@electric-sql/pglite` runs one in the process. Read `src/lib/server/ai/proposals/lifecycle.ts` (who may decide, until when),
`execute-proposal.ts` and `revert-proposal.ts`. Leave out scopes, receipts as messages, `durable-step-execution`, leases and the fence: they are for plans whose steps
commit one by one. When everything a plan touches is in one database, one transaction replaces them.

**Collect.** `change` and `delete` tools never write. Each call checks its input and the note, adds a step `{ action, noteId, before, after }` and answers
"noted, nothing has happened yet". Keep a picture of the planned text per note, so that a second step on one note has the first one's `after` as its `before`.
Also remember the revision each note had when the plan first touched it. Store the proposal when the turn has ended. Steps come from
your own code, never from a text that looks like a proposal.

**Approve**, in one transaction:

```sql
update proposal set state = 'done', decided_by = $2, decided_at = clock_timestamp()
where id = $1 and user_id = $2 and state = 'open' and expires_at > clock_timestamp()
returning steps, revisions
```

1. No row: refused. The condition is in the statement itself, so of two approvals at once only one gets the row.
2. Carry out the stored steps, each as `update … where id = … and revision = <expected>`. The expected revision of a later step is the one the earlier step left.
3. One step finds no row: roll back to a savepoint taken after the claim, set `conflict`, commit. Nothing of the plan is left, the decision is.
4. Store the revision each note has afterwards. The model is not asked again.

**Undo** is a second plan, not a rollback: claim it with `state = 'done'` and the same user, then per note put back the first step's `before`, only where the
revision is still the one the plan left. Others go to `conflicts`. Keep deleted notes as rows, or store title and text, so they can come back under the same id.

- Give every edit a new revision, also edits by people. Comparing texts misses an edit that was taken back.
- `now()` is the start of the transaction; use `clock_timestamp()` for the deadline.
- A run of several steps in v10r commits one by one and stops at a conflict; this guide's version is all or nothing.

**Added from the retest, not tested again**

- When the model fails halfway, drop the steps collected so far and say so: half a plan may do harm.
- A model can send text PostgreSQL does not store (a NUL character). Refuse it at the tool, or what is shown and what is stored differ.
