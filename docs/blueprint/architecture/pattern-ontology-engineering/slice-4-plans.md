# Slice 4 — before and after plans, per scenario

Generated from the benchmark result files: before = Slice 3 (`19d25b9`, `composition-results.json` at that commit),
after = Slice 4 (`pattern-library/bench/composition-results.json`). The full plan texts are in each file's `plans`.
Revised expectations; dev (design), untouched holdout, exposed holdout and fresh are kept apart. Back to [slice-4.md](./slice-4.md).

## Dev (design) scenarios

### S1 — "mcp authorization"

- **Before** (4/4): steps `passwordless-auth`, `rate-limiting`, `hosted-mcp`, `mcp-authorization`, `ai-tool-harness`, `ai-surfaces`, `durable-step-execution`, `deskbot-approval-gate`, `untrusted-content-boundary`, `mcp-client`. Needs required: email-delivery, external-api, key-value-store, llm-provider, relational-db; conditional: —. unnecessary ai-tool-harness, ai-surfaces, durable-step-execution, deskbot-approval-gate, untrusted-content-boundary, mcp-client; spurious required needs external-api, llm-provider.
- **After** (4/4): steps `passwordless-auth`, `rate-limiting`, `hosted-mcp`, `mcp-authorization`. Needs required: email-delivery, key-value-store, relational-db; conditional: —. all expectations met.

### S2 — "rate limiting"

- **Before** (0/1): steps `hierarchical-cache`. Needs required: —; conditional: key-value-store. missing rate-limiting; unnecessary hierarchical-cache.
- **After** (1/1): steps `rate-limiting`. Needs required: key-value-store; conditional: —. all expectations met.

### S3 — "hosted mcp"

- **Before** (2/2): steps `passwordless-auth`, `rate-limiting`, `hosted-mcp`, `mcp-authorization`, `mcp-app-provider`. Needs required: email-delivery, key-value-store, relational-db; conditional: —. unnecessary passwordless-auth, mcp-authorization, mcp-app-provider; spurious required needs email-delivery, relational-db.
- **After** (2/2): steps `rate-limiting`, `hosted-mcp`. Needs required: key-value-store; conditional: —. all expectations met.

### S4 — "agentic parametric modeling"

- **Before** (7/7): steps `passwordless-auth`, `rate-limiting`, `hosted-mcp`, `mcp-authorization`, `derivation-key`, `provenance-record`, `agentic-parametric-modeling`. Needs required: email-delivery, key-value-store, relational-db; conditional: web-worker. all expectations met.
- **After** (5/5): steps `passwordless-auth`, `rate-limiting`, `hosted-mcp`, `mcp-authorization`, `agentic-parametric-modeling`. Needs required: email-delivery, key-value-store, relational-db; conditional: web-worker. all expectations met.

### S5 — "architecture engineering"

- **Before** (1/1): steps `architecture-engineering`. Needs required: —; conditional: —. all expectations met.
- **After** (1/1): steps `architecture-engineering`. Needs required: —; conditional: —. all expectations met.

### S6 — "grounded answers", "graph rag"

- **Before** (1/2): steps `ai-tool-harness`, `ai-surfaces`, `layered-rag`. Needs required: llm-provider, relational-db, vector-search; conditional: graph-db. missing graph-rag; unnecessary ai-tool-harness, ai-surfaces.
- **After** (2/2): steps `graph-rag`, `layered-rag`. Needs required: graph-db, llm-provider, relational-db, vector-search; conditional: —. all expectations met.

### S7 — "encryption key rotation"

- **Before** (2/2): steps `job-scheduling`, `encryption-key-ring`. Needs required: relational-db, scheduler; conditional: —. all expectations met.
- **After** (2/2): steps `job-scheduling`, `encryption-key-ring`. Needs required: relational-db, scheduler; conditional: —. all expectations met.

### S8 — "resilient multi-source lookup"

- **Before** (4/4): steps `hierarchical-cache`, `resilience-policy`, `deadline-propagation`, `multi-source-aggregation`. Needs required: external-api; conditional: key-value-store, relational-db. all expectations met.
- **After** (4/4): steps `hierarchical-cache`, `resilience-policy`, `deadline-propagation`, `multi-source-aggregation`. Needs required: external-api; conditional: key-value-store, relational-db. all expectations met.

### S9 — "name check"

- **Before** (6/6): steps `rate-limiting`, `hierarchical-cache`, `resilience-policy`, `deadline-propagation`, `multi-source-aggregation`, `name-check`, `evidence-status-dimensions`. Needs required: external-api, key-value-store; conditional: relational-db. unnecessary evidence-status-dimensions.
- **After** (6/6): steps `rate-limiting`, `hierarchical-cache`, `resilience-policy`, `deadline-propagation`, `multi-source-aggregation`, `name-check`. Needs required: external-api, key-value-store; conditional: relational-db. all expectations met.

### S10 — "database branch refresh"

- **Before** (0/1): steps `hierarchical-cache`, `critical-path-deferred-tail`, `stale-while-revalidate`. Needs required: —; conditional: key-value-store. missing database-branch-refresh; unnecessary hierarchical-cache, critical-path-deferred-tail, stale-while-revalidate; needs missing relational-db, external-api.
- **After** (1/1): steps `database-branch-refresh`. Needs required: external-api, relational-db (pinned postgres); conditional: —. all expectations met.

## Holdout (untouched)

### H1 — "background jobs"

- **Before** (1/1): steps `job-scheduling`. Needs required: relational-db, scheduler; conditional: —. all expectations met.
- **After** (1/1): steps `job-scheduling`. Needs required: relational-db, scheduler; conditional: —. all expectations met.

### H2 — "magic link login"

- **Before** (0/1): steps —. Needs required: —; conditional: —. missing passwordless-auth; needs missing relational-db, email-delivery.
- **After** (1/1): steps `passwordless-auth`. Needs required: email-delivery, relational-db; conditional: —. all expectations met.

### H3 — "file uploads to object storage"

- **Before** (0/2): steps `resilience-policy`. Needs required: —; conditional: key-value-store. missing file-uploads, object-storage-adapter; unnecessary resilience-policy; needs missing object-storage.
- **After** (2/2): steps `object-storage-adapter`, `file-uploads`. Needs required: object-storage; conditional: —. all expectations met.

### H4 — "notification outbox"

- **Before** (0/1): steps `durable-step-execution`. Needs required: relational-db; conditional: —. missing notification-outbox; needs missing scheduler.
- **After** (1/1): steps `notification-channels`, `notification-settings-matrix`, `notification-outbox`. Needs required: relational-db; conditional: email-delivery, external-api, scheduler. all expectations met.

### H6 — "optimistic updates with rollback"

- **Before** (1/1): steps `optimistic-mutation`. Needs required: —; conditional: —. all expectations met.
- **After** (1/1): steps `optimistic-mutation`. Needs required: —; conditional: —. all expectations met.

### H7 — "crash-safe multi-step work"

- **Before** (1/1): steps `durable-step-execution`. Needs required: relational-db; conditional: —. all expectations met.
- **After** (1/1): steps `durable-step-execution`. Needs required: relational-db; conditional: —. all expectations met.

### H8 — "gdpr data export and erasure"

- **Before** (0/1): steps `derivation-key`, `provenance-record`. Needs required: relational-db; conditional: —. missing gdpr-data-rights; unnecessary derivation-key, provenance-record.
- **After** (1/1): steps `gdpr-data-rights`. Needs required: relational-db; conditional: graph-db, object-storage. all expectations met.

### H9 — "web push notifications"

- **Before** (0/2): steps `latency-tracing`. Needs required: —; conditional: —. missing web-push, service-worker-caching; unnecessary latency-tracing; needs missing service-worker, relational-db.
- **After** (2/2): steps `service-worker-caching`, `web-push`. Needs required: relational-db, service-worker; conditional: —. all expectations met.

### H10 — "typed url search params"

- **Before** (1/1): steps `url-search-state`. Needs required: —; conditional: —. all expectations met.
- **After** (1/1): steps `url-search-state`. Needs required: —; conditional: —. all expectations met.

## Exposed holdout

### H5 — "stale-while-revalidate caching"

- **Before** (3/3): steps `hierarchical-cache`, `critical-path-deferred-tail`, `stale-while-revalidate`. Needs required: —; conditional: key-value-store. all expectations met.
- **After** (3/3): steps `hierarchical-cache`, `critical-path-deferred-tail`, `stale-while-revalidate`. Needs required: —; conditional: key-value-store. all expectations met.

## Fresh independent evaluation (scored once, Slice 4 only)

No before: the set was written after the implementation froze (`16d360d`). See [slice-4.md §9](./slice-4.md#9-fresh-independent-evaluation).

### F1 — "let people sign in with Face ID, Touch ID or a hardware security key", "ask for a one-time authenticator code again before risky account changes"

- **Plan** (0/2): steps —. Needs required: —; conditional: —. missing passkeys, passwordless-auth; needs missing relational-db, email-delivery, key-value-store.

### F2 — "flash a short message that fades away after a user saves or deletes something, with an undo button"

- **Plan** (0/1): steps —. Needs required: —; conditional: —. missing toasts.

### F3 — "throttle repeated requests coming from the same IP address or email within a time window"

- **Plan** (1/1): steps `rate-limiting`. Needs required: key-value-store; conditional: —. all expectations met.

### F4 — "publish articles written in markdown, with drafts and a version per language", "let readers leave remarks under each article"

- **Plan** (0/4): steps `derivation-key`, `provenance-record`. Needs required: relational-db; conditional: —. missing blog-engine, markdown-pipeline, comments, rate-limiting; unnecessary derivation-key, provenance-record; needs missing key-value-store, object-storage.

### F5 — "let users upload a profile picture that the server resizes and keeps in a bucket"

- **Plan** (0/2): steps —. Needs required: —; conditional: —. missing file-uploads, object-storage-adapter; needs missing object-storage.

### F6 — "wipe stale user data automatically once it is older than N days"

- **Plan** (0/2): steps —. Needs required: —; conditional: —. missing data-retention, job-scheduling; needs missing relational-db, scheduler, object-storage.

### F7 — "let people add my web app to their phone's home screen", "show a friendly page instead of the browser error when the connection drops"

- **Plan** (0/2): steps `resilience-policy`, `deadline-propagation`, `external-service-runtime`. Needs required: container-host; conditional: key-value-store. missing web-app-manifest, service-worker-caching; unnecessary resilience-policy, deadline-propagation, external-service-runtime; spurious required needs container-host; needs missing service-worker.

### F8 — "record which pages visitors view myself, without a third-party tracking script", "see how many visitors make it through each step of the signup flow"

- **Plan** (1/2): steps `pageview-collector`. Needs required: relational-db; conditional: —. missing funnels.

### F9 — "make my app feel faster"

- **Plan** (expected ambiguous between `optimistic-mutation`, `intent-preloading`, `critical-rendering-path`, `stale-while-revalidate`, `no-waterfall-loading`, `hierarchical-cache`): steps —. Needs required: —; conditional: —. all expectations met.

### F10 — "keep bots from spamming my signup form"

- **Plan** (expected ambiguous between `honeypot`, `proof-of-work-captcha`, `rate-limiting`): steps —. Needs required: —; conditional: —. all expectations met.

### F11 — `desk-spreadsheet-panel`, `desk-explorer`

- **Plan** (3/3): steps `desk-workspace`, `desk-spreadsheet-panel`, `desk-explorer`. Needs required: relational-db; conditional: —. all expectations met.

### F12 — `stale-while-revalidate`

- **Plan** (3/3): steps `hierarchical-cache`, `critical-path-deferred-tail`, `stale-while-revalidate`. Needs required: —; conditional: key-value-store. all expectations met.
