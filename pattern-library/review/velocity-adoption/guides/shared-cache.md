# Shared cache: adoption guide

For `hierarchical-cache`, `stale-while-revalidate`, `singleflight`. No package is needed; Redis is only one possible store.

**Core files**

| File | Take |
|---|---|
| `src/lib/server/cache/tiered.ts` | The entry with its own time, the bounded memory, `cacheKey`, the owner rule, jitter |
| `src/lib/server/cache/swr.ts` | The order of a read and the renewal behind the answer |
| `src/lib/server/cache/singleflight.ts` | `coalesce`: join, count the waiting, stop when all left. `claimRefresh`: one process renews |

Leave out `client.ts`, `redis.md`, `caching.md`, showcases and the batching.

**Must hold**

1. The key is built from everything that changes the value: name, scope, owner, input. `cacheKey` wants a finished text. For a structured input
   write it canonically yourself: sort property names, keep the order of lists.
2. Freshness is stored in the value (`at`, `freshSeconds`), not read from the store's expiry. The store keeps it for fresh plus stale time.
3. Order of a read: memory, then one shared flight per key that asks the store and only then calculates.
4. The renewal, completely: claim with "only if absent"; **read the store again**, another process may just have finished; calculate; write;
   release the claim. The claim lives at least as long as the calculation may take. After a failure let it expire: that is the pause.
5. The claim is only for renewing. A reader with nothing usable calculates at once and never waits for another process.
6. Hand the renewal to the host (`keepAlive`), with its rejection caught.
7. **Two time limits the three files do not have**: one per store call (v10r's is in its Redis client, 2 s) and one for the calculation. The waits
   of one read add up: a cold read asks the store and writes to it. A store that is down, silent or full of nonsense counts as a miss.
8. Check what the store returns: shape, numbers, still usable by your own clock.
9. The jitter in `tiered.ts` rounds to whole seconds, so it vanishes for lifetimes of a few seconds. Keep the fraction.
10. One reader's signal ends that reader's wait. Only when nobody waits is the calculation stopped, and then nobody may join it.
11. Without a store, values with an owner still belong in the bounded memory; the card's advice to skip memory for them assumes a store.

Memory hands the same object to every reader. Treat it as read-only or copy it.

**The renewal in short**

```ts
if (!(await store.set(claim, '1', { expiresInSeconds: longestCalculation, onlyIfAbsent: true }))) return;
const newer = await readStore(key);
if (!newer || !isFresh(newer)) await calculateAndWrite(key);
await store.delete(claim);
```

**Added from the retest, not tried by a worker again**

- Remove the "renewal is running" mark before the promise given to the host settles. Otherwise the next old read joins a finished renewal.
- After asking the store, look at memory again and keep the younger value.
- After a failed renewal the claim is a pause only while the store works. Without one, every old read tries the origin again.
- Refuse input that is not JSON (`Map`, `NaN`, class instances): two such values can get the same key.
