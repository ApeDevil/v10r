# Durable step execution: adoption guide

No single file shows the whole contract: `src/lib/server/notifications/outbox.ts` retries but has one step, `src/lib/server/ai/proposals/execute-proposal.ts` has steps but
never retries. Take the claim from the first and the receipts from the second.

```sql
-- claim: one statement
update run set status = 'running', attempts = attempts + 1, seen_at = clock_timestamp() where id = (
  select id from run where status = 'waiting' or (status = 'running' and seen_at < clock_timestamp() - $lease)
  order by created limit 1 for update skip locked) returning id, attempts, input;
-- fence and sign of life: first statement of every step's transaction, and of the one that ends the run
update run set seen_at = clock_timestamp() where id = $1 and attempts = $2 and status = 'running' returning id;
```

1. The fence compares **attempts**, not only the status. The library's `lockExecuting` looks at the status alone; that is enough only because
   such a run is never started again. With retries, the successor's run is `running` too, and the old worker would write into it.
2. Database step: fence, effect and receipt in one transaction. If the result cannot be stored, the effect goes as well.
3. External step: renew the lease, call **outside** any transaction, then a transaction with fence and receipt. The key is run id and step position,
   never the attempt.
4. A step without a result still gets a receipt (`null`).
5. Fence matches no row: stop, change nothing, not even the status.
6. A run whose last allowed attempt died is `dead`: do that before each claim, or it stays `running` for ever.
7. `now()` stands still inside a transaction; use `clock_timestamp()`.
8. With one connection (PGlite) a database step makes everyone wait. Read the finished steps after the claim, not before.

**Added from the retest, not tested again**

- Write `done` in the transaction of the last receipt. Otherwise a crash between the two leaves a finished run open, and on its last try it ends as `dead`.
- Add the lease to the fence: a worker whose lease has run out must not renew it, even if nobody has taken the run yet.
  Such a worker leaves the status alone too: reporting the run as `done` there hides the steps that are missing.
- Give database steps a time limit too, below the lease.
- With one shared connection, waiting for it uses up the lease of a healthy worker.
- Look for dead workers also when a status is read, not only before a claim.
