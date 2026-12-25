# Expensive work, shared and bounded: adoption guide

For `bounded-work-coalescing`. One file is the whole pattern; no package is needed.

**Core files**: `src/lib/server/resilience/work-coalescing.ts`. It imports `ResilienceError` from `./errors`; replace it by your own error.
`work-coalescing.test.ts` beside it lists the cases worth testing. The runtime doc is background and can be skipped.

**Must hold**

1. Join, start or refuse is decided in one step without `await`. The place and the identity are taken before the work starts.
2. The identity is a finished text in v10r's code. From a structured job build it yourself: owner first, then everything that changes the result,
   property names sorted at every level, the order of lists kept.
3. Copy the job, and build the identity and run the work from the same copy. The caller may change its object afterwards.
4. The place is held until the work has really ended, also when it was told to stop and does not listen.
5. When the last one leaves, the run is no longer joinable first, then its signal aborts.
6. Work that throws at once behaves like work that rejects: start it inside an `async` function.
7. Refuse a limit that is not a number of at least 1. v10r's `Math.max(1, limit)` turns `NaN` into no limit at all.
8. All who joined get the same bytes. Say that they are read-only, or copy them per request.

**The step in short**

```ts
const existing = runs.get(key);
if (existing) return join(existing, signal);
if (held >= limit) return Promise.reject(new BusyError());
held++;                                   // given back in the work's own finally, not when a caller leaves
runs.set(key, run);
```

Limits hold per process. Several servers each have their own.

**Added from the retest, not tried by a worker again**: v10r forgets a finished run a few microtasks after its work has ended, so an equal request in
between joins it. Clean up in the `finally` directly around the work.
