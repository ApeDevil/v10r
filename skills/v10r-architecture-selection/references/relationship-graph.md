# v10r pattern relationship graph

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

Every pattern in an adoption relationship, in a valid build order (foundations and constituents first, ties in registry order). *Builds on*: must be available (the target's own equivalent satisfies it). *Composes*: constituents, each required, conditional (adopt when its condition holds) or optional (an enhancement). *Specializes*: a narrower realization; the generalization's invariants hold and its foundations and constituents apply, but it is never built twice. *Needs* are the pattern's own infrastructure needs by level; adopting it also takes the required and conditional needs of its foundations and required constituents.

| # | Pattern | Agent skill | Builds on | Composes | Specializes | Needs |
|---|---|---|---|---|---|---|
| 1 | `state-management` (light) | `v10r-foundations` | — | — | — | v10r's implementation uses llm-provider |
| 2 | `responsive-sidebar` (deep) | `v10r-foundations` | — | — | — | v10r's implementation uses service-worker |
| 3 | `navigation-structure` (light) | `v10r-foundations` | — | — | — | — |
| 4 | `modal-layer-stack` (deep) | `v10r-foundations` | — | — | — | — |
| 5 | `keyboard-shortcuts` (light) | `v10r-foundations` | `modal-layer-stack` | — | — | — |
| 6 | `page-header` (light) | `v10r-foundations` | — | — | — | — |
| 7 | `app-shell-layout` (deep) | `v10r-foundations` | — | `responsive-sidebar`, `page-header`, `navigation-structure` (optional) | — | — |
| 8 | `component-system` (deep) | `v10r-foundations` | — | — | — | — |
| 9 | `schema-validated-forms` (deep) | `v10r-foundations` | — | — | — | — |
| 10 | `validation-timing` (light) | `v10r-foundations` | `schema-validated-forms` | — | — | — |
| 11 | `multi-step-forms` (light) | `v10r-foundations` | `schema-validated-forms` | — | — | — |
| 12 | `resource-anchor-integrity` (light) | `v10r-integrity` | — | — | `source-of-truth-gate` | — |
| 13 | `graph-modeling` (light) | `v10r-data` | — | — | — | required graph-db |
| 14 | `graph-traversal` (light) | `v10r-data` | `graph-modeling` | — | — | required graph-db |
| 15 | `object-storage-adapter` (light) | `v10r-data` | — | — | — | required object-storage · v10r's implementation uses relational-db |
| 16 | `file-uploads` (deep) | `v10r-foundations` | `object-storage-adapter` | — | — | required object-storage · v10r's implementation uses relational-db |
| 17 | `passwordless-auth` (deep) | `v10r-identity-safety` | — | — | — | required relational-db, email-delivery |
| 18 | `session-lifecycle-ui` (light) | `v10r-foundations` | `passwordless-auth` | — | — | — |
| 19 | `auth-forms` (deep) | `v10r-foundations` | `passwordless-auth` | — | — | — |
| 20 | `route-guards` (deep) | `v10r-identity-safety` | — | — | — | conditional relational-db |
| 21 | `passkeys` (light) | `v10r-identity-safety` | `passwordless-auth` | — | — | required relational-db · v10r's implementation uses email-delivery |
| 22 | `rate-limiting` (deep) | `v10r-identity-safety` | — | — | — | conditional key-value-store |
| 23 | `hosted-mcp` (light) | `v10r-foundations` | `rate-limiting` | — | — | v10r's implementation uses relational-db |
| 24 | `mcp-protocol-evolution` (deep) | `v10r-foundations` | `hosted-mcp` | — | — | — |
| 25 | `mcp-authorization` (deep) | `v10r-foundations` | `hosted-mcp`, `passwordless-auth`, `rate-limiting` | — | — | required relational-db · v10r's implementation uses email-delivery |
| 26 | `step-up-verification` (light) | `v10r-identity-safety` | `passwordless-auth`, `rate-limiting` | — | — | required relational-db · conditional key-value-store · v10r's implementation uses email-delivery |
| 27 | `admin-area` (light) | `v10r-identity-safety` | `route-guards` | — | — | required relational-db |
| 28 | `consent-cookies` (light) | `v10r-identity-safety` | — | — | — | — |
| 29 | `ai-tool-harness` (deep) | `v10r-intelligence` | — | — | — | required llm-provider · v10r's implementation uses relational-db |
| 30 | `ai-surfaces` (deep) | `v10r-intelligence` | `ai-tool-harness` | — | — | required llm-provider · conditional relational-db |
| 31 | `chatbot-session` (light) | `v10r-intelligence` | `ai-surfaces` | — | — | required llm-provider |
| 32 | `graph-rag` (light) | `v10r-intelligence` | — | — | — | required graph-db, vector-search, relational-db, llm-provider |
| 33 | `layered-rag` (deep) | `v10r-intelligence` | — | `graph-rag` (optional) | — | required relational-db, vector-search, llm-provider · conditional graph-db |
| 34 | `retrieval-endpoints` (deep) | `v10r-intelligence` | `layered-rag` | — | — | required relational-db, vector-search, llm-provider · conditional graph-db |
| 35 | `turn-trace` (light) | `v10r-intelligence` | `ai-surfaces` | — | — | required relational-db |
| 36 | `consent-gated-sessions` (light) | `v10r-features` | `consent-cookies` | — | — | — |
| 37 | `notification-channels` (light) | `v10r-features` | — | — | — | required relational-db · conditional email-delivery, external-api |
| 38 | `notification-stream` (light) | `v10r-features` | — | — | — | required relational-db · conditional key-value-store |
| 39 | `notification-settings-matrix` (light) | `v10r-features` | — | — | — | required relational-db |
| 40 | `notification-outbox` (light) | `v10r-features` | — | `notification-channels`, `notification-settings-matrix`, `notification-stream` (optional) | — | required relational-db · conditional scheduler |
| 41 | `job-scheduling` (deep) | `v10r-features` | — | — | — | required relational-db, scheduler · v10r's implementation uses object-storage |
| 42 | `data-retention` (light) | `v10r-identity-safety` | `job-scheduling` | — | — | required relational-db, scheduler · conditional object-storage |
| 43 | `analytics-rollups` (light) | `v10r-features` | `job-scheduling` | — | — | required relational-db, scheduler |
| 44 | `service-worker-caching` (light) | `v10r-features` | — | — | — | required service-worker |
| 45 | `pwa-update-flow` (light) | `v10r-features` | `service-worker-caching` | — | — | required service-worker |
| 46 | `web-push` (light) | `v10r-features` | `service-worker-caching` | — | — | required service-worker, relational-db |
| 47 | `threlte-integration` (light) | `v10r-features` | — | — | — | — |
| 48 | `model-viewer-customizer` (light) | `v10r-features` | `threlte-integration` | — | — | — |
| 49 | `product-connection-engine` (deep) | `v10r-features` | — | `threlte-integration` (optional) | — | — |
| 50 | `asset-production-engine` (deep) | `v10r-features` | — | — | — | — |
| 51 | `comments` (light) | `v10r-features` | `rate-limiting`, `route-guards` | — | — | required relational-db |
| 52 | `age-gate` (deep) | `v10r-identity-safety` | — | — | — | conditional external-api, relational-db |
| 53 | `tribe` (deep) | `v10r-features` | `route-guards`, `rate-limiting` | `age-gate` (conditional) | — | required relational-db |
| 54 | `markdown-pipeline` (light) | `v10r-features` | — | — | — | v10r's implementation uses object-storage, relational-db |
| 55 | `blog-engine` (deep) | `v10r-features` | — | `markdown-pipeline`, `comments` (optional) | — | required relational-db · conditional object-storage |
| 56 | `markdown-editor` (light) | `v10r-features` | `markdown-pipeline` | — | — | — |
| 57 | `prerendered-docs-site` (light) | `v10r-features` | `markdown-pipeline` | — | — | — |
| 58 | `desk-workspace` (deep) | `v10r-features` | — | — | — | conditional relational-db |
| 59 | `desk-spreadsheet-panel` (light) | `v10r-features` | `desk-workspace` | — | — | — |
| 60 | `desk-mobile-chrome` (light) | `v10r-features` | `desk-workspace` | — | — | — |
| 61 | `desk-panel-menus` (light) | `v10r-features` | `desk-workspace` | — | — | — |
| 62 | `desk-explorer` (light) | `v10r-features` | `desk-workspace` | — | — | — |
| 63 | `intent-driven-execution` (deep) | `v10r-velocity` | — | — | `data-computation-efficiency` | — |
| 64 | `hierarchical-cache` (deep) | `v10r-velocity` | — | — | — | conditional key-value-store |
| 65 | `singleflight` (deep) | `v10r-velocity` | `hierarchical-cache` | — | — | conditional key-value-store |
| 66 | `critical-path-deferred-tail` (deep) | `v10r-velocity` | — | — | — | v10r's implementation uses relational-db |
| 67 | `pageview-collector` (light) | `v10r-features` | `consent-gated-sessions`, `critical-path-deferred-tail` | — | — | required relational-db · optional key-value-store |
| 68 | `user-journeys` (light) | `v10r-features` | `pageview-collector` | — | — | required relational-db |
| 69 | `funnels` (light) | `v10r-features` | `pageview-collector` | — | — | required relational-db |
| 70 | `stale-while-revalidate` (deep) | `v10r-velocity` | `hierarchical-cache`, `critical-path-deferred-tail` | `singleflight` (conditional) | — | conditional key-value-store |
| 71 | `resilience-policy` (deep) | `v10r-velocity` | — | — | — | conditional key-value-store |
| 72 | `provider-routing` (light) | `v10r-intelligence` | `resilience-policy` | — | — | required llm-provider · conditional key-value-store |
| 73 | `data-movement-efficiency` (deep) | `v10r-foundations` | — | — | `cost-efficient-design` | — |
| 74 | `data-computation-efficiency` (deep) | `v10r-foundations` | — | — | `cost-efficient-design` | — |
| 75 | `resource-entitlement` (deep) | `v10r-identity-safety` | — | — | `cost-efficient-design` | — |
| 76 | `data-meaning-efficiency` (deep) | `v10r-features` | — | — | `cost-efficient-design` | — |
| 77 | `deadline-propagation` (deep) | `v10r-velocity` | — | — | — | v10r's implementation uses relational-db |
| 78 | `latency-tracing` (deep) | `v10r-velocity` | — | — | — | v10r's implementation uses relational-db |
| 79 | `external-service-runtime` (deep) | `v10r-foundations` | — | `deadline-propagation`, `resilience-policy`, `latency-tracing` (optional) | — | required container-host |
| 80 | `performance-budget-ratchet` (deep) | `v10r-velocity` | — | — | — | — |
| 81 | `query-budget` (deep) | `v10r-velocity` | `performance-budget-ratchet` | — | — | required relational-db |
| 82 | `heavy-dependency-quarantine` (deep) | `v10r-velocity` | `performance-budget-ratchet` | — | — | — |
| 83 | `adaptive-spatial-rendering` (deep) | `v10r-features` | — | `heavy-dependency-quarantine` | — | — |
| 84 | `scroll-driven-spatial-transformation` (deep) | `v10r-features` | — | — | `adaptive-spatial-rendering` | — |
| 85 | `side-effect-free-components` (deep) | `v10r-velocity` | `performance-budget-ratchet` | — | — | — |
| 86 | `scenario-harness` (deep) | `v10r-velocity` | `performance-budget-ratchet` | — | — | v10r's implementation uses key-value-store |
| 87 | `multi-source-aggregation` (deep) | `v10r-features` | `resilience-policy`, `deadline-propagation`, `hierarchical-cache` | — | — | required external-api · conditional key-value-store, relational-db |
| 88 | `name-check` (deep) | `v10r-features` | `multi-source-aggregation`, `rate-limiting` | — | — | conditional key-value-store |
| 89 | `source-of-truth-gate` (deep) | `v10r-integrity` | — | — | — | v10r's implementation uses relational-db, llm-provider |
| 90 | `software-assurance` (deep) | `v10r-integrity` | — | — | — | — |
| 91 | `risk-proportionate-assurance` (light) | `v10r-integrity` | — | — | `software-assurance` | — |
| 92 | `derivation-key` (deep) | `v10r-integrity` | — | — | — | conditional relational-db · v10r's implementation uses llm-provider, graph-db |
| 93 | `reproducible-artifact-build` (deep) | `v10r-integrity` | — | — | — | — |
| 94 | `pattern-index` (deep) | `v10r-foundations` | `reproducible-artifact-build` | — | — | — |
| 95 | `agent-experience` (deep) | `v10r-foundations` | — | `pattern-index` | — | — |
| 96 | `agent-skills` (deep) | `v10r-foundations` | `reproducible-artifact-build` | — | — | — |
| 97 | `provenance-record` (deep) | `v10r-integrity` | — | `derivation-key` | — | required relational-db · v10r's implementation uses vector-search |
| 98 | `asset-production-pipeline` (deep) | `v10r-features` | `rate-limiting` | `asset-production-engine`, `derivation-key`, `provenance-record`, `hosted-mcp` (conditional), `threlte-integration` (optional) | — | — |
| 99 | `durable-step-execution` (deep) | `v10r-integrity` | — | — | — | required relational-db |
| 100 | `deskbot-approval-gate` (deep) | `v10r-intelligence` | `ai-tool-harness`, `ai-surfaces` | `durable-step-execution` | — | required relational-db, llm-provider |
| 101 | `ai-deskbot` (light) | `v10r-intelligence` | `deskbot-approval-gate` | — | — | required llm-provider, relational-db |
| 102 | `desk-ai-effects` (light) | `v10r-features` | `desk-workspace`, `ai-deskbot` | — | — | — |
| 103 | `versioned-document-session` (deep) | `v10r-integrity` | — | — | — | required relational-db |
| 104 | `dynamic-attributes` (deep) | `v10r-foundations` | — | `versioned-document-session` | — | v10r's implementation uses relational-db |
| 105 | `asset-rights-manifest` (deep) | `v10r-integrity` | — | — | `source-of-truth-gate` | — |
| 106 | `encryption-key-ring` (deep) | `v10r-identity-safety` | `job-scheduling` | — | — | required relational-db, scheduler |
| 107 | `url-search-state` (deep) | `v10r-foundations` | — | — | `state-management` | — |
| 108 | `form-draft-recovery` (deep) | `v10r-foundations` | `schema-validated-forms` | — | — | — |
| 109 | `untrusted-content-boundary` (deep) | `v10r-intelligence` | `ai-tool-harness`, `deskbot-approval-gate` | — | — | required llm-provider |
| 110 | `agent-actions` (deep) | `v10r-intelligence` | `ai-tool-harness`, `ai-surfaces`, `deskbot-approval-gate`, `untrusted-content-boundary` | — | — | required llm-provider |
| 111 | `mcp-client` (deep) | `v10r-intelligence` | `ai-tool-harness`, `untrusted-content-boundary`, `deskbot-approval-gate` | — | — | required llm-provider, external-api, relational-db |
| 112 | `mcp-app-provider` (deep) | `v10r-intelligence` | `hosted-mcp` | — | — | — |
| 113 | `agentic-parametric-modeling` (deep) | `v10r-features` | `hosted-mcp` | `mcp-authorization`, `mcp-app-provider` (optional), `threlte-integration` (optional) | `asset-production-engine` | conditional web-worker |
| 114 | `portable-experience` (deep) | `v10r-intelligence` | — | `mcp-app-provider` (conditional) | — | — |
| 115 | `agent-to-agent` (deep) | `v10r-intelligence` | `untrusted-content-boundary`, `deskbot-approval-gate` | — | — | required relational-db, external-api |
| 116 | `generative-ui` (deep) | `v10r-intelligence` | `component-system`, `untrusted-content-boundary` | — | — | required llm-provider · v10r's implementation uses relational-db |
| 117 | `webmcp` (light) | `v10r-intelligence` | `agent-actions` | — | — | — |
| 118 | `ag-ui-endpoint` (light) | `v10r-intelligence` | `agent-actions` | — | — | required llm-provider |
| 119 | `agent-observability` (light) | `v10r-intelligence` | `turn-trace` | — | — | — |
| 120 | `agentic-architecture` (deep) | `v10r-foundations` | — | `agent-actions`, `untrusted-content-boundary`, `turn-trace`, `mcp-protocol-evolution` (conditional), `mcp-client` (conditional), `agent-to-agent` (conditional), `ag-ui-endpoint` (conditional), `generative-ui` (conditional), `agent-skills` (conditional), `webmcp` (optional), `agent-observability` (optional), `mcp-app-provider` (optional) | — | — |
| 121 | `ai-eval-regression-suite` (deep) | `v10r-intelligence` | `turn-trace` | — | — | required llm-provider |
| 122 | `cost-efficient-design` (light) | `v10r-foundations` | — | — | — | — |

## Infrastructure → patterns

- **relational-db** (Relational database; v10r: PostgreSQL (Neon) through Drizzle): `mcp-authorization`, `agentic-architecture`, `session-lifecycle-ui`, `auth-forms`, `translated-database-content`, `postgres-connection`, `schema-type-inference`, `queries-mutations-split`, `polyglot-freshness`, `temporal-data-modeling`, `dev-to-prod-schema-workflow`, `database-branch-refresh`, `database-bootstrap-seed`, `passwordless-auth`, `oauth-sign-in`, `route-guards` (conditional), `grant-requests`, `passkeys`, `step-up-verification`, `cross-device-sign-in`, `admin-area`, `gdpr-data-rights`, `data-retention`, `debug-pairing`, `audit-log`, `ai-surfaces` (conditional), `deskbot-approval-gate`, `layered-rag`, `retrieval-endpoints`, `chatbot-session` (conditional), `graph-rag`, `turn-trace`, `image-metadata-reader`, `ai-deskbot`, `pageview-collector`, `user-journeys`, `funnels`, `analytics-rollups`, `notification-outbox`, `notification-channels`, `notification-stream`, `notification-settings-matrix`, `job-scheduling`, `web-push`, `asset-production-pipeline`, `agentic-parametric-modeling`, `blog-engine`, `comments`, `tribe`, `age-gate` (conditional), `desk-workspace` (conditional), `desk-spreadsheet-panel` (conditional), `desk-mobile-chrome` (conditional), `desk-panel-menus` (conditional), `desk-ai-effects`, `desk-explorer` (conditional), `screen-read-model`, `query-budget`, `multi-source-aggregation` (conditional), `name-check` (conditional), `one-time-payment`, `derivation-key` (conditional), `provenance-record`, `durable-step-execution`, `versioned-document-session`, `dynamic-attributes`, `encryption-key-ring`, `untrusted-content-boundary`, `agent-actions`, `mcp-client`, `agent-to-agent`, `generative-ui`, `webmcp`, `ag-ui-endpoint`, `agent-observability`, `ai-eval-regression-suite`, `portable-workspace` (conditional), `consented-remote-run` (conditional)
- **vector-search** (Vector search; v10r: pgvector inside PostgreSQL): `layered-rag`, `retrieval-endpoints`, `graph-rag`
- **graph-db** (Graph database; v10r: Neo4j Aura over the HTTP Query API): `neo4j-connection`, `graph-modeling`, `graph-traversal`, `polyglot-freshness`, `database-bootstrap-seed` (conditional), `gdpr-data-rights` (conditional), `layered-rag` (conditional), `retrieval-endpoints` (conditional), `graph-rag`
- **key-value-store** (Shared key-value store; v10r: Redis (Upstash, REST)): `hosted-mcp` (conditional), `mcp-protocol-evolution` (conditional), `mcp-authorization` (conditional), `agentic-architecture` (conditional), `external-service-runtime` (conditional), `voice-input` (conditional), `oauth-sign-in` (conditional), `step-up-verification` (conditional), `proof-of-work-captcha` (conditional), `rate-limiting` (conditional), `ai-token-budget` (conditional), `provider-routing` (conditional), `notification-stream` (conditional), `asset-production-pipeline` (conditional), `agentic-parametric-modeling` (conditional), `comments` (conditional), `tribe` (conditional), `hierarchical-cache` (conditional), `stale-while-revalidate` (conditional), `singleflight` (conditional), `resilience-policy` (conditional), `multi-source-aggregation` (conditional), `name-check` (conditional), `mcp-app-provider` (conditional), `portable-experience` (conditional)
- **object-storage** (Object storage; v10r: Cloudflare R2 over the S3 API): `file-uploads`, `object-storage-adapter`, `gdpr-data-rights` (conditional), `data-retention` (conditional), `image-metadata-reader`, `blog-engine` (conditional), `asset-delivery-pipeline` (conditional)
- **scheduler** (Scheduler; v10r: Vercel cron calling the jobs runner): `grant-requests` (conditional), `data-retention`, `analytics-rollups`, `notification-outbox` (conditional), `job-scheduling`, `encryption-key-ring`
- **llm-provider** (LLM provider; v10r: provider-agnostic AI SDK adapters): `agentic-architecture`, `database-bootstrap-seed` (conditional), `ai-token-budget`, `ai-tool-harness`, `ai-surfaces`, `deskbot-approval-gate`, `layered-rag`, `retrieval-endpoints`, `chatbot-session`, `provider-routing`, `chatbot-site-awareness`, `graph-rag`, `turn-trace`, `image-metadata-reader`, `ai-deskbot`, `desk-ai-effects`, `untrusted-content-boundary`, `agent-actions`, `mcp-client`, `agent-to-agent`, `generative-ui`, `webmcp`, `ag-ui-endpoint`, `agent-observability`, `ai-eval-regression-suite`, `pim-sheet-transform`
- **email-delivery** (Email delivery; v10r: Resend): `mcp-authorization`, `session-lifecycle-ui`, `auth-forms`, `passwordless-auth`, `passkeys`, `step-up-verification`, `notification-outbox` (conditional), `notification-channels` (conditional), `agentic-parametric-modeling`
- **external-api** (External API; v10r: per pattern, named in when/why): `agentic-architecture` (conditional), `voice-input` (conditional), `database-branch-refresh`, `oauth-sign-in`, `notification-outbox` (conditional), `notification-channels` (conditional), `tribe` (conditional), `age-gate` (conditional), `multi-source-aggregation`, `name-check`, `one-time-payment`, `mcp-client`, `agent-to-agent`, `consented-remote-run` (conditional)
- **web-worker** (Web worker; v10r: browser dedicated workers): `read-aloud` (conditional), `agentic-parametric-modeling` (conditional), `main-thread-budget`
- **service-worker** (Service worker; v10r: SvelteKit service worker): `service-worker-caching`, `pwa-update-flow`, `web-push`
- **wasm-toolchain** (WebAssembly toolchain; v10r: Rust compiled with wasm-pack): `wasm-compute-kernel`
- **container-host** (Container host; v10r: Podman locally, a container host remotely): `wasm-compute-kernel` (conditional), `external-service-runtime`
