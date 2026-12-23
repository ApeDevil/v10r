# Ops

Operations, deployment, and observability.

## Contents

| File | Main Topics |
|------|-------------|
| **[deployment.md](./deployment.md)** | • Vercel serverless (live, `main` only, no previews), • Container target (planned), • Adapter selection, • Runtime parity (Node 22) |
| **[shipping.md](./shipping.md)** | • agreed it works in the conversation → `squash-into-main.sh` (gated tree, one commit, plain push) → GitHub `main`, • development vs shipping mode, • release cadence (Mon/Thu windows, urgent path, skip check, status wording), • `gitlab-sync.yml` (GitHub `main` → GitLab `main`), • one-time setup (one GitLab token, Vercel Node 22), • recovery and rollback |
| **[cloud-database-changes.md](./cloud-database-changes.md)** | • Schema changes from a Claude Code cloud session (no `db:push` there), • `db:schema-diff`: SQL from two commits' Drizzle schemas, offline, • rehearsal on a temporary Neon branch through the Neon connector, then apply and verify, • what needs ApeDevil's decision (drops, type changes), • rollback |
| **[dev-cli.md](./dev-cli.md)** | • `vr` dispatcher (cwd-aware, any repo), • `vr dc` / `vr dv` (release from a codespace or through Vercel's build), • compose-derived container/service + `.vrrc` git overrides, • ship train (feature→dev→main; branch-only under `PROMOTION=conversation`), • container-gated validate, • `vr ref` refresh chain (registry → excerpts → RAG ingest), • rollback & safety flags |
| **[hosting.md](./hosting.md)** | • Domain strategy, • Subdomain setup, • Platform configuration |
| **[logging.md](./logging.md)** | • Console-based logging (no Pino/Sentry), • `handleError` errorId envelope, • Vercel Logs, • What never to log |
| **[cost-safety.md](./cost-safety.md)** | • No spend beyond the subscription, • December 2026 crawl incident, • static first, • crawlable address (bounded address space), • bounded service calls and logging, • spend watchdog, • stopping a project by hand |
| **[provider-governance.md](./provider-governance.md)** | • What Vercel, Neon and Upstash offer against spend, bots and processor risk, • what this account has switched on (2026-12-12), • Spend Management scope and delay, • deployment retention, • verified bots and the RFC 9421 trust boundary, • DPA/transfer status, • owner actions |
| **[production-acceptance.md](./production-acceptance.md)** | • Checks before a release (`vr dp --dry-run`, readiness probe), • the release and unpause order, • fifteen manual checks after it, • watching spend and usage, • when to pause, • rollback, • what local evidence cannot show |
| **[third-party-source.md](./third-party-source.md)** | • Corresponding source for copyleft binaries the site serves, • exact upstream commits, checked on demand before distribution, • rebuild recipe with hash check, • NOTICE in `/third-party-licenses.txt`, • nothing in the repository or deployment |
| **[caching.md](./caching.md)** | • Edge caching, • Redis/Upstash, • Cache strategies |
