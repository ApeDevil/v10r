# runtime-lab

v10r's reference **external service** — the second runtime v10r deploys and measures. What it serves: a deterministic order-lifecycle rules engine behind an authenticated HTTP API, in its own container. The pattern, its contract chain, security model, Render setup and measurements: [`docs/blueprint/architecture/external-service.md`](../../docs/blueprint/architecture/external-service.md). The live demo: `/showcases/external-service`.

| File | Role |
|---|---|
| `src/order.rs` | the domain — pure, no HTTP |
| `src/contract.rs` | wire types + OpenAPI document (the API's single authority) |
| `src/http.rs` | routes, bearer auth, bounds, request id, `Server-Timing`, access log |
| `src/config.rs` | `SERVICE_TOKEN` (≥32 chars; required unless the `CALLER_` settings are set), `PORT` (8080), `HOST` (0.0.0.0) |
| `src/caller_identity.rs`, `src/issuer_keys.rs` | optional: checks a Vercel identity token and holds the issuer's keys |
| `openapi.json` | generated contract — `UPDATE_OPENAPI=1 cargo test` |
| `check-manifest.json` | written by `scripts/external-service/check.sh` when fmt, clippy and tests pass |
| `Containerfile` | the one image for Podman and Render (context: this directory) |
| `measurements.md` | dated runs, their conditions and what was left out after measuring |
| `render.yaml` | Render Blueprint — prepared, not applied |

```bash
bash scripts/external-service/check.sh    # Rust gate (pinned container; --host for local cargo)
bash scripts/external-service/smoke.sh    # build + exercise the image
podman compose --profile external-service up -d runtime-lab
```
