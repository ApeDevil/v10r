# Jobs and scheduling: adoption guide

Read `blank-project.md` first. No package. The database can be any store that keeps the four operations below.

**Core files**

| File | Take |
|---|---|
| `src/lib/server/jobs/index.ts` | The registry's shape and `jobsDueOn`; not the jobs |
| `src/lib/server/jobs/runner.ts` | Claim, renew, run, release, log |
| `src/routes/api/cron/due/+server.ts`, `src/routes/api/cron/[job]/+server.ts` | The two calls of an outside clock |
| `src/lib/server/http/cron-guard.ts` | The secret, compared in constant time. An unset secret refuses everything |
| `src/lib/server/jobs/scheduler.ts` | The clock of a host that keeps running. Nothing starts it until `src/hooks.server.ts` imports it |
| `src/env.ts` | SvelteKit 3: declare each variable here, then import it from `$app/env/private` |

**The store**, which v10r writes as SQL in `runner.ts`:

```ts
interface RunStore {
	claim(job: string, token: string, leaseMs: number): Promise<boolean>; // atomic: free or lapsed only
	renew(job: string, token: string, leaseMs: number): Promise<void>; // only with the same token
	release(job: string, token: string): Promise<void>; // only with the same token
	append(run: { job: string; status: 'success' | 'failure'; error: string | null }): Promise<void>;
}
```

**Must hold**

1. The registry is an ordered list; its order is the order of the run, makers before users.
2. A job that throws is a `failure` with its reason; the next job still runs. Every run that ended is recorded, a `skipped` one never.
3. The claim is released in `finally`. A second start while a run lives is `skipped`; after it ended the job runs again, so jobs must bear repetition.
4. **Order holds only inside one sweep.** If the clock fires twice, the second sweep skips `collect` because it runs, and goes straight on to
   what needs its output. v10r does not handle this. Let a job name what it needs and wait until that run has ended before it starts:
   `for (const needed of job.needs ?? []) await runEnded(needed);`
5. A job with a schedule of its own (`standalone`) is left out of the sweep and runs by its name.
6. An interval clock runs every job each time, weekly ones too: cadence then means "at least this often".
7. Look a name up with `Object.hasOwn` or a `Map`; `/api/cron/constructor` is a 404.
8. Two ticks of the interval may overlap; the claim covers that.

**Ignore in `jobs.md`**: the limit is 20 calls a minute per client, not 5 an hour per job, and the routes do return the reason of a failure.
Leave out `vercel.json`, `waitUntil`, the platform detection, the rate limiter and the admin page unless the need names them.

**Added from the retest, not tried by a worker again**

- `runEnded` needs a fifth operation, `holder(job)`: the token of the run that is live now, or `null`. Read it before your own claim and wait until
  it is another one. Waiting for "nobody runs" can last for ever with a short interval. Reading the runs back is a sixth.
- Start the interval from `init` in `src/hooks.server.ts`, not while building. `ServerInit` comes from `@sveltejs/kit/hooks`.
- If the day can be set, fix it once per sweep and hand it to each job. A claim per job makes a simultaneous sweep of another day skip.
- A list of runs in memory grows without end; a database needs a retention job.
