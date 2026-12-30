# The local world

The whole site on one cloud machine: PostgreSQL, Redis and the app, with people who have a past. Nothing
in it can reach Neon, Upstash or any other service, and nothing of it is part of the production build.
Linux only; it needs the PostgreSQL server programs and `redis-server`, which cloud sessions have.

```bash
bun run world:start            # dev server
bun run world:start --build    # production build; the only one whose timing means something
bun run world:residents --count 10 --account-days 40 --tribe test:campfire --member-days 30
bun run world:residents --admin
bun run world:stop             # ends everything and removes it
```

The site answers on <http://localhost:5190>. Run `world:start` again after a paused session, after a crash,
after editing a file, or to change between dev server and build: it starts what is missing and keeps the
people. A changed database schema starts an empty database. `world:residents --help` lists its options.

## How it works

| Part | File |
|---|---|
| The site runs from a copy of the checkout in the temporary folder, so builds and generated files of the checkout stay as they are | [`source-copy.ts`](source-copy.ts) |
| It refuses to start when `.env*` or the shell names an address outside the machine; the copy gets no `.env*` file | [`outside-addresses.ts`](outside-addresses.ts), [`world-environment.ts`](world-environment.ts) |
| Once running, every Node process of the site refuses a connection that leaves the machine | [`loopback-only.ts`](loopback-only.ts) |
| The production drivers for Neon and Upstash talk to the local servers, so the app is not told anything | [`service-bridge.ts`](service-bridge.ts) |
| Recordings for Cloudflare go to `127.0.0.1:5192`; `bun run audio chat` listens there, otherwise transcription is out | [`loopback-only.ts`](loopback-only.ts) |
| People are written to the database with their age, consent and a session; no mail, no provider | [`residents.ts`](residents.ts) |

`world:residents` prints each resident with a `cookie` in the shape of Playwright's `context.addCookies`:

```js
const [resident] = JSON.parse(execFileSync('bun', ['run', '--silent', 'world:residents'], { encoding: 'utf8' }));
await context.addCookies([resident.cookie]);
```

Give Playwright the user agent of a normal Chrome; the headless one counts as a bot.

## The test seed

`/test-seed/ANY-NAME` is a page whose Tribe has every action on, age votes included. Its seed type `test` lies in
[`overlay/`](overlay/), which is laid over the copy and exists nowhere else. `test-seed.test.ts` fails when the
site's own sources know it. A feature that needs its own ground in the local world adds its files to the overlay.

## What it does not show

- **Rate limits count, but start at zero** after a restart of Redis. Visitors share the limits
  by address when they connect from one address, as browsers here do; a script can use any `127.x.y.z`.
- **No pgvector:** `vector` columns are text, so search by meaning does not work.
- **No outside service:** mail, sign-in through a provider, AI answers, the graph and file storage fail as they
  would in an outage.
- **Neon's own behaviour**, such as waking from sleep and distance in the network.
