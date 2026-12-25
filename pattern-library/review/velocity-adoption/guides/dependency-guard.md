# Guard around outside vendors: adoption guide

For `resilience-policy` and `deadline-propagation`. No package is needed; Redis only when several servers must share the breaker.

**Core files**

| File | Take |
|---|---|
| `src/lib/server/http/deadline.ts` | `remainingMs`, the clamp in `child`, the timer that is set again when it fires early |
| `src/lib/server/resilience/breaker.ts` | The idea of `trip` and `recordFailure`; not the Redis part |
| `src/lib/server/resilience/bulkhead.ts` | Handing the place to the next in line |
| `src/lib/server/resilience/retry.ts` | One budget, pause by chance over the whole range |

`errors.ts` and `shedding.ts` are a few lines each; write your own. `runtime.md` (33 KB) is background.

**The parts do not nest as they are.** `deadline.run` inside `bulkhead.run` gives the place back when the time is over, while work that ignores its
signal still runs: with one place, four ran at once. The other way round, a caller who gave up stays in line and its work starts later, unless `bulkhead.run` gets its signal (since #427, after this trial). So write one
attempt as a single function, in this order:

1. Time left, minus what the caller wants to keep? Else `late`.
2. Is the vendor stopped? Else `stopped`. Optional and more than half full? `shed`.
3. Wait for a place, at most for the time left. Whoever gives up leaves the line.
4. Look at time and vendor **again**: both may have changed while waiting.
5. Run the work with a signal; stop waiting at the smaller of time left and the attempt's limit.
6. **First record the failure, then give the place back**, and give it back when the work ends, not when the wait ends.

```ts
try { return await Promise.race([running, late]); }
catch (error) { vendor.failed(error); throw error; }
finally { clearTimeout(timer); running.then(leave, leave); }
```

**Must hold**

- Only the vendor's failures count. Refusals and faults of the caller do not. A time-out counts, except when only a sliver of the request was left.
- v10r counts from the first failure and forgets everything after one success, so a vendor that fails every second call is never stopped.
  "N failures within a time" needs a list of times.
- Try again only what is repeatable, never after a refusal or when the vendor has just been stopped; then return the vendor's error, not `stopped`.
- The pause is `Math.random() * limit`, and it is skipped when it would outlast the request.
- Attach a catch to the work before racing it, and start it inside an `async` function. A listener on the signal that throws is still not covered.
- `NaN` as a limit means no limit in `bulkhead.ts`. Refuse it.

**Added from the retest, not tried by a worker again**

- When a vendor is stopped, refuse those who are in line at once instead of letting them wait for a place.
- "Only a sliver was left" needs a number. Two workers chose a quarter and a half of the time the attempt would normally get.
- `setTimeout` fires at once for more than 2,147,483,647 ms. Limit the time of a request.
