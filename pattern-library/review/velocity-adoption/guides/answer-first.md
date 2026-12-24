# Answer first, and say where the time went: adoption guide

For `critical-path-deferred-tail` and `latency-tracing`. No package is needed; of the platform only a way to keep the process awake.

**Core files**

| File | Take |
|---|---|
| `src/lib/server/platform/after-response.ts` | The wrapper: hand the work to the host, catch and log |
| `src/lib/server/http/request-timing.ts` | Spans, the header, name cleaning |
| `src/lib/server/http/request-timing.hook.ts` | Who sees the detail. Two rules stand only here, see 5 and 6 |

**Must hold**

1. Only what the answer depends on comes before it. The secondary work starts after the save succeeded, never beside it.
2. v10r's wrapper calls the work at once, so its first synchronous part still delays the answer. Start it in a later turn:
   `new Promise((done) => setImmediate(done)).then(work)`.
3. Every piece of secondary work has its own catch. Without the host's `keepAlive` it is lost when the process is frozen.
4. A log line names the effect and the kind of error, not `error.message`: messages quote the customer's data.
   A `log` or `keepAlive` that fails must not turn a saved order into an error.
5. Everyone gets `total`. Steps and `unattributed` only when the staff check says exactly `true`; failed or unknown means no.
   Start the check beside the work, catch its rejection at once, and wait for it before the header is written: a slow yes is still a yes.
   Hand over the secondary work after that wait, as the last act before the answer.
6. Never put the steps into an answer that a shared cache stores (`public`, `s-maxage`): the next visitor would get them.
7. A name in `Server-Timing` is a token. Replace other characters, cut the length, and make names unique afterwards: two cleaned names can be equal,
   or equal to `total`. Number them in the order the steps start, or parallel steps swap names. Limit their number; v10r drops everything after 64 without a word.
8. Steps that run at the same time add up to more than the clock. `total` minus the sum then hides a gap. Use the union of the intervals:

```ts
let [sum, end] = [0, 0];
for (const [from, to] of spans.sort(([one], [other]) => one - other)) {
	sum += Math.max(0, to - Math.max(from, end));
	end = Math.max(end, to);
}
```

9. A step is recorded in `finally`, so a failed one shows its time too. Errors and unknown addresses carry the header as well.

Only for v10r: AsyncLocalStorage (pass the clock as an argument instead), the database wrapper, `waitUntil`.
