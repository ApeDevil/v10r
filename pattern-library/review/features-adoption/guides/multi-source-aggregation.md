# Multi-source aggregation: adoption guide

Read `blank-project.md` first. No package, no Redis, no database: one process can keep all four guards in memory.
Take the order of the guards from `src/lib/server/name-check/check.ts` (`runSource`, `coverageStatusFor`). The rest of that file is name checking.

**Files behind the card's rules, not on the card**

| File | Take |
|---|---|
| `src/lib/server/name-check/quota.ts` | The local part only |
| `src/lib/server/name-check/errors.ts`, `fetch-json.ts` | One error class with a kind, one outgoing call |
| `src/lib/server/http/deadline.ts` | `run()`: stop waiting, abort the call |
| `src/lib/server/resilience/breaker.ts`, `bulkhead.ts` | The idea; both import Redis and logging helpers |

**One source, guards in this order**

```ts
if (!source.search) return row('manual_only');
const known = answers.get(query); // successes only
if (known) return row('ok', known);
try {
	if (breaker.isOpen()) throw new SourceError('breaker_open');
	if (!quota.take()) throw new SourceError('quota_exhausted'); // last, right before the call: check and count in one step
	const found = await withDeadline(2000, (signal) => source.search(query, signal)); // covers reading the body too
	breaker.succeeded();
	answers.set(query, found);
	return row('ok', found);
} catch (error) {
	const status = statusOf(error); // one function, every error has one status
	if (countsAgainstSource(error)) breaker.failed(); // failures and time-outs of the call, not breaker_open or quota_exhausted
	return row(status);
}
```

**Must hold**

1. The answer is always 200 with one row per source. Only a bad request of the caller is a 4xx, before any call.
2. Every row has the link for a search by hand, whatever its status, with the query encoded.
3. All sources run at the same time, each with its own deadline below the promised total.
4. Check the shape of an answer. `fetch-json.ts` only casts; another shape is `unavailable`, not a crash and not an empty success.
5. Failures are never stored as answers, and what a source said about its error is neither shown nor logged.
6. Several processes count apart. A shared allowance needs a shared store; say so or use one.
7. If you limit simultaneous calls, ask the breaker again after waiting: v10r asks only before.

**Leave out** the credentials rule when no source needs a key, and "POST, never `?q=`": it protects unreleased brand names, not searches.

**Added from the retest, not tried by a worker again**

- Equal searches at the same moment should share one call, or each spends a piece of the allowance.
- A 429 with `Retry-After` opens the breaker for that time; put an upper limit on it.
- A source without an address is `unavailable` before the quota is touched.
- If you add a limit on simultaneous calls, the wait belongs inside the deadline. In v10r it lies outside.
- Values that worked for one process: 3 failures in 2 minutes, a pause of 60 seconds, 2 to 2.5 seconds for each call.
