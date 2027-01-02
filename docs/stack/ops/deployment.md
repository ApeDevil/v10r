# Deployment

Multi-target deployment proving runtime portability via SvelteKit's adapter system. Today only the Vercel serverless target is wired; the container target is a planned portability goal.

## Targets and adapters

| Target | Runtime | Platform | Adapter | Status |
|--------|---------|----------|---------|--------|
| Serverless | Node.js | Vercel | `adapter-vercel` | Live |
| Container | Bun | Koyeb | `svelte-adapter-bun` (fallback `adapter-node`) | Planned |

**How a change reaches production:** squash into GitHub `main` (once ApeDevil and Claude agree it works) → `gitlab-sync.yml` copies it to GitLab `main` → ApeDevil deploys from maki with `vr dp` (prebuilt upload). Only `main` can build on Vercel, and only when the commit message carries `[deploy-vercel]` (`vercel.json` `git.deploymentEnabled` and `ignoreCommand`) — there are no preview deployments. Full flow, setup and recovery: [shipping.md](./shipping.md).

## Runtime parity

Node 22 is the engine everywhere the code is gated or run: cloud sessions (Node 22 from the
cloud image), the local container (`Containerfile.dev` copies `node:22`), `package.json`
`engines` (`^22.20.0 || >=24.5.0`), and the functions (`adapter-vercel` `runtime: 'nodejs22.x'`, also on the
route-level `config` exports). A build on Vercel takes its engine from
`package.json` `engines.node`, which overrides the project's **Node.js Version** setting
([Vercel](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions)); an open
range like ours means the newest major Vercel offers (26.x on 2026-12-23), so a `[deploy-vercel]`
build runs on an engine `validate:build` (Node 22) does not test.

The floor is 22.20 (24.5 on Node 24) because those are the first releases with OpenSSL 3.5, which a client needs to offer post-quantum hybrid key exchange ([Upstash](https://upstash.com/blog/post-quantum-tls-is-live-on-every-upstash-product)).

## Adapters

The `sveltekit()` options in `vite.config.ts` hardcode `adapter-vercel` (`runtime: 'nodejs22.x'`). The container adapters (`svelte-adapter-bun`, `adapter-node`) are not installed and there is no `Dockerfile` or `DEPLOY_TARGET` switch yet. Swapping adapters needs no application code changes — that portability is the point.

## Known limitations

- **Bun on Vercel:** SvelteKit isn't officially listed (Next.js, Express, Hono, Nitro only) — may break without warning.
- **Vercel lock-in:** proprietary features (image optimization, ISR) create migration friction; the adapter system contains it.

See [vendors.md](../vendors.md#vercel) for pricing, free tier limits, and platform alternatives.

## Related

- [../../blueprint/deployment.md](../../blueprint/deployment.md) - Detailed deployment guide (adapters, env parity, scheduled jobs, monitoring)
- [../core/bun.md](../core/bun.md) - Runtime
- [../core/sveltekit.md](../core/sveltekit.md) - Adapters
- [hosting.md](./hosting.md) - Domain configuration
