# Redis (Upstash)

In-memory key-value store, hosted on **Upstash** over HTTP REST (no persistent TCP, no connection pool). Backs rate limiting, the circuit breaker, and ephemeral counters.

## Why was it chosen?

- HTTP-only transport works in serverless and edge runtimes with no connection state — TCP clients (`ioredis`) can't.
- Sliding-window rate limiting ships in the SDK (`@upstash/ratelimit`).

See [vendors.md](../vendors.md) for pricing details and provider alternatives.

## Known limitations

**Deserialization surprises:**
- Numbers stored as strings come back typed as `number`, not `string`. Don't assume type roundtrip fidelity — validate on read.

**Key scanning:**
- `KEYS *` scans the full keyspace synchronously. At 100K+ keys it blocks and degrades performance. Use `SCAN` with a cursor instead.

**Missing hash keys:**
- `hgetall` returns `null` for a missing hash key, not an empty object `{}`. Guard against this before iterating.

**Free tier inactivity:**
- Databases inactive for 14 days are archived and require manual restoration. Not suitable for infrequently accessed production data without a keep-alive strategy.

**Consistency model:**
- Redis is not ACID. It is eventually consistent under replication. Do not use it as the source of truth for financial or transactional data.

**Latency from region mismatch:**
- Upstash routes requests to the nearest replica. If your function region and Redis region differ, expect 500ms+ latency. Co-locate regions.

## When Upstash refuses or fails

The client in `src/lib/server/cache/client.ts` guards itself, because the free database is an accelerator and every consumer has a fallback.

- **Failure kinds.** `classifyRedisFailure` reads only the server's words (never the command the SDK appends): `quota` (limit, bandwidth, 429), `configuration` (bad token or URL), `transient` (unreachable, timeout, 5xx, an HTML error page), `command` (`WRONGTYPE`, `NOSCRIPT`, a syntax error, a script error) and `refused` (any other server refusal, such as a write refused while reads still answer).
- **What is suspended.** A `command` error suspends nothing. `transient` and `configuration` suspend every command. `quota` and `refused` suspend the lane of the refused command: a refused write suspends writes only, so reads (revocation epochs, cached values) keep working.
- **Cool-down and probes.** The first cool-down is 30 s (`transient`), 60 s (`refused`) or 10 min (`quota`, `configuration`), and each failed probe doubles it up to 1 h. After a cool-down exactly one command probes; every other command in the lane is refused locally with `RedisSuspendedError` until the probe answers. Concurrent failures count as one suspension and one log line.
- **Bounds per instance.** Each request times out after 2 s and is retried at most once. Auto-pipelining is off, so every request is one command and one lane, and a refusal is never hidden inside a pipeline's 200 answer (that is why the guard never engaged in December 2026). Continued refusal costs at most about 730 sent writes and 730 log lines a month per instance, whatever the demand. The analytics buffers hold at most their `pendingCap` keys meanwhile and count every dropped unit.
- **Restart.** The state is per process: a new instance sends one command, then suspends again at the first cool-down.
- **Not suspended.** Fail-closed consumers (the shared in-flight limit, optional AI budget) see the same rejection either way and still refuse. Nothing falls back to Postgres, QStash or a paid tier.

## Connection latency tiers

Upstash is always-on over HTTP — no cold starts, no connection warmup. Round-trip time reflects only network distance to the Upstash region:

| Tier | Latency | Meaning |
|------|---------|---------|
| Fast | < 50ms | Upstash region matches the deployment region |
| Normal | 50–200ms | Cross-region or moderate network distance |
| Degraded | > 200ms | Region mismatch (see above) or network issues |

Live at `/showcases/db/cache/connection`.

## Related

- [postgres.md](./postgres.md) - Relational data, ACID transactions
- [neo4j.md](./neo4j.md) - Graph data, relationship traversal
- [r2.md](./r2.md) - Object storage for files and blobs
