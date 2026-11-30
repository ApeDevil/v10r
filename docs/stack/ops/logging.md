# Logging

Console-based logging with a structured error envelope. No logging library and no external error tracker are installed — what exists is deliberate, small, and honest.

## What actually exists

| Surface | Where | Shape |
|---------|-------|-------|
| Error envelope | `handleError` in `src/hooks.server.ts` | Mints a `crypto.randomUUID()` errorId and emits one structured JSON line (`errorId`, `status`, `path`, `route`, `message`, `stack`); the client gets `{ message, errorId }` only |
| Everything else | ~160 direct `console.error/warn/log` calls across server modules | Plain console lines, aggregated by Vercel Logs |
| Aggregation | **Vercel Logs** | Free, zero config |

There is no Pino, no Sentry, and no shared logger module — `handleError` is the only structured emission. If error volume ever justifies a tracker, wiring one starts at that single choke point.

What v10r has instead of log-based observability: vendor health panels (`src/lib/server/monitoring/{neon,neo4j,r2,upstash}.ts` → `/admin/db`), the perf observatory (`src/lib/server/perf/` → `/admin/perf`), MCP usage telemetry (`src/lib/server/mcp/telemetry/`), and AI cost accounting (`src/lib/server/ai/provider-usage.ts`).

## Known limitations

- **Vercel Logs:** 1-hour retention, no search/filter on free tier. Use Axiom or Better Stack for longer retention.

**Security requirements (load-bearing):**
- Never log passwords, API keys, session tokens, or full AI prompts/responses (PII risk, storage cost).
- AI logging: record tokens/costs, never message content.

## Safe failure diagnostics and their trust assumptions

A failure is logged with `describeFailure(err, context)` (`src/lib/server/errors/index.ts`), never with
the error's message, body, headers or URL. A diagnostic is **built** from permitted fields:
- the error's type, from a closed set;
- our own `kind`;
- a recognized code (our own, a SQLSTATE class, a Node system code);
- a numeric status;
- the types in the cause chain;
- stack frames only from trusted locations;
- the caller's context.

Nothing is filtered out of external text. `src/lib/server/errors/unsafe-logging.gate.test.ts` holds the
server tree to this, with an empty allowance.

What this does **not** establish, and what the rule therefore depends on:

- **Context values must really be internal identifiers.** `formatDiagnostic` writes a context value only
  if it looks like an owned identifier:
  - a plain token with no URL scheme;
  - no credential format and no long opaque run (`containsSecretShape`);
  - anything else becomes `?`.

  This is a check of *shape*, not of origin. A value supplied by a user or a provider that happens to
  look like an identifier (a file name, an email local part, a short token) passes. The caller is
  responsible for putting only its own ids in the context (`documentId`, `storageKey`, a table name).
  The detector narrows the damage of a mistake; it does not make arbitrary values safe.
- **The credential-shape detector is not secret exclusion.** `CREDENTIAL_SHAPES` recognizes known
  formats and long high-entropy runs. A short or unusual secret has no recognizable shape and is not
  caught. The protection is that external text never enters a diagnostic, not that the detector finds
  secrets in it.
- **A recognized code is still a claim by the code that set it.** Our own `ServerError` codes are
  ours. A driver's SQLSTATE or a Node errno is kept only when its class is in the recognized list; an
  unrecognized code is dropped.
- **Classifiers may read external text, never copy it.** `classifyAiError` and `classifyDbError` read a
  provider's or driver's text to choose a kind. Only the kind enters a diagnostic.
- **New modules keep the boundary.** A new adapter, job or domain logs through `describeFailure` (AI:
  `describeAiFailure`). It never writes `err.message`, `String(err)` or a raw error object to a log
  line, a trace or a persisted record. The gate catches the direct forms, not every indirect one (a
  message copied into a variable first), so review still matters.

## Related

- [deployment.md](./deployment.md) - Platform configuration
- [../ai/ai-sdk.md](../ai/ai-sdk.md) - AI request logging
- [../capabilities/api.md](../capabilities/api.md) - the error envelope contract
