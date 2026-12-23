# v10r Pattern MCP — the stdio transport

A read-only MCP server that makes v10r's "emulate, don't clone" contract executable: coding agents query curated pattern cards — docs, code entry points, tests, showcase proof, and the invariants that must hold — instead of grepping the repo.

**This directory is a transport, not the product.** The pattern library itself lives in
[`../pattern-library/`](../pattern-library/): `registry.json` (the records), `schema.ts`
(their shape and validation rules), `load.ts` (disk read), `validate.ts` (the drift guard).
The hosted HTTP transport is `src/lib/server/mcp/`, and the app reads the same registry
through the `#patterns/*` subpath import (package.json `imports`) — one record set, three readers.

Which way to connect (hosted, this container, or the offline package) is answered for visitors at `/showcases/mcp#connect`. What each way guarantees, costs and records, which parts are released or deployed, and what an authorized hosted surface would add: [docs/blueprint/abuse/access-guarantees.md](../docs/blueprint/abuse/access-guarantees.md). Interactive showcase: `/showcases/mcp` — registry stats, dependency graph, container architecture, and the protocol handshake, computed live from `registry.json`. Design rationale: [docs/blueprint/architecture/pattern-mcp.md](../docs/blueprint/architecture/pattern-mcp.md).

## How it works

Bun TypeScript on the official MCP TypeScript SDK v2 (`@modelcontextprotocol/server`): the SDK's `serveStdio` owns JSON-RPC framing, the 2025-11-25 `initialize` handshake and the stateless 2026-07-28 era (`server/discover`, per-request `_meta`), pinning one era per connection from its opening message. v10r owns only the tools and the error hygiene around them (`tool-server.ts`). The client spawns the **bundled** server — `server.bundle.js`, the SDK inlined by `bun run mcp:bundle:build` — as an ephemeral container with a read-only repo mount, no network and no `node_modules`:

```bash
podman run -i --rm --network=none -v <repo>:/v10r:ro docker.io/oven/bun:1.4.5 bun /v10r/mcp/server.ts
```

`server.ts` is the stable entry: it imports nothing that needs installing and starts the bundle, so registrations made before the SDK migration keep working unchanged. `bun mcp/stdio-server.ts` serves the same thing from source wherever `node_modules` is installed.

| File | Role |
|---|---|
| `server.ts` | The registered entry: dependency-free, starts `server.bundle.js` |
| `stdio-server.ts` | The server source: identity and instructions, `serveStdio` over the stdio registry, lifecycle (exits on stdin EOF / SIGTERM — no orphan containers) |
| `server.bundle.js` | Generated: `stdio-server.ts` with the SDK inlined, what `server.ts` runs in the container. Its first line records an input digest; `bun run mcp:bundle:check` (in `validate`) fails when it is stale |
| `tool-server.ts` | The one bridge from a v10r tool registry to the SDK's `McpServer` — shared with the hosted transport (`#mcp/*`): registry-owned argument validation, generic error on a throw, `diag` stripped, build `_meta` |
| `security.ts` | Path containment (realpath prefix check) + secret denylist + bounded excerpts |
| `tools.ts` | The nine tools — a thin stdio adapter over the shared query layer in `../pattern-library/query.ts` (the hosted transport reads the same module) |
| `snippet.ts` + `snippet-rules.json` | `validate_snippet` rule engine |
| `public-excerpts.snapshot.json` | Generated excerpt snapshot served by the hosted transport |
| `local/` | The offline package: the hosted public registry bundled for Node with its snapshot, a verifying launcher, and the user guide (`local/README.md`). `bun run mcp:local:build` writes `local/dist/`; design and trust model below |
| `server.test.ts` / `smoke.ts` | `bun:test` units (SDK in-memory connections, both eras) / spawned-subprocess test of `server.ts`, the bundle and the source |

The records, their schema, and the drift guard (`bun run patterns:validate`) live in
[`../pattern-library/`](../pattern-library/).

## Offline package (`local/`)

`mcp/local/` turns the hosted public registry into a standalone stdio package for people who want the
tools without a clone, a container or a request per call (#334 evaluated it, #351 built it). It is
the hosted code, not a third reader: `server-entry.ts` serves `publicPatternRegistry` through the
shared `tool-server.ts`, and `bun run mcp:local:build` bundles it for Node with everything inlined: the
SDK, the registry, the excerpt snapshot and the verification projection. The one build-time change is
`src/app.css`, which `snippet/rules.ts` reads through Vite's `import.meta.glob`: the build inlines it.
`server.mjs` is about 8 MB, 89% data; the `.tgz` is about 2.3 MB.

What a release is: `server.mjs`, `launcher.mjs` (Node built-ins only), `package.json` (`private`, no
dependencies), the user guide `README.md`, and `integrity.json` with the size and SHA-256 of each and
the registry snapshot digest. The SHA-256 of `integrity.json` is the **trusted integrity digest**.
`mcp/local/release.json` records it in the repository with the input digest and Bun version. A release
is published with the owner's SSH signature over `integrity.json` (#358): `launcher.mjs install`
accepts only a signature by a key the user pinned with `trust`, confirmed by a fingerprint typed in. The package's
dependencies stay out of the web app and the main lockfile: it has none, and the build uses the
SDK version the app already pins.

- **Reproducible:** `bun run mcp:local:check` builds twice and archives twice (sorted entries, zero
  mtimes and owners, `gzip -n`) and fails on any byte difference; with unchanged inputs and the same
  Bun it also reproduces the recorded digest. `bun run mcp:local:build --record` records a new release.
- **Parity:** `src/lib/server/mcp/patterns/local-package.test.ts` (in `validate`) builds the package,
  starts `server.mjs` under `unshare -rn` (no network namespace, where the kernel allows it) and
  `node --permission` (it may read only itself), and requires byte-identical answers to the hosted
  registry for valid calls, a refusal for every invalid one, the same nine tool definitions, and
  `-32602` for tools the public surface does not have.
- **Signature, tamper and rollback:** `launcher.mjs install <dir>` refuses a release unless
  `integrity.json` is signed (`mcp/local/signature.ts`: Ed25519 `SSHSIG`, Node's own crypto, so the
  launcher stays built-ins only and needs no OpenSSH) by a trusted key, refuses an older or reused
  version, and refuses anything but the signed manifest's exact files, and keeps the three newest releases in a store. Each start
  verifies again; a release that no longer verifies is refused and the newest earlier one that does is
  served. `rollback` and `status` are explicit. `mcp/local/launcher.test.ts` (in `test:mcp`) pins it.

Not carried over: the `explore_patterns` MCP App view, `subscriptions/listen`, hosted telemetry and
rate limits (nothing to protect). Unsupported hosts: anything that only connects to remote servers,
ChatGPT on the web among them.

Decisions before anything is published:

- **Identity:** the name `v10r-patterns-local`, kept `private` so nothing reaches npm by accident.
- **Host (decided on #324):** GitHub Releases of a separate public distribution repository, so this
  repository needs no tags. Its creation is an owner step.
- **Signing (built, #358):** the owner's `ssh-keygen -Y sign -n v10r-patterns-local` over
  `integrity.json`, the public key in `mcp/local/allowed_signers` and its fingerprint published a second
  time as a GitHub signing key. The key, the file and the first signature are owner steps;
  [`local/RELEASING.md`](local/RELEASING.md) lists them and `bun run mcp:local:rehearse` runs the chain
  with temporary keys. npm provenance and GitHub artifact attestations would need a release workflow on
  GitHub Actions, which this repository does not run.

## Tools

1. `search_patterns` — ranked lexical search, hits graded strong/partial/weak (weak-only = not covered); `detail` ids/compact/summary; `category`/`tier`/`maturity` facets; `query: "*"` browses the category map; `terms: true` adds how the Domain Lexicon read each word (bridges and cautions show by default)
2. `get_pattern` — the card by `id`, or up to 5 by `ids`; `sections` returns part of each and names what it withheld
3. `get_file_excerpt` — bounded line-numbered read of referenced repo files (max 250 lines; secrets denied); `section` (or a `#heading` on the path) reads one heading or declaration
4. `trace_capability` — concept → docs → code → tests → showcase trail
5. `recommend_emulation_plan` — deterministic, dependency-ordered plan assembly (no inference); `target_infra` marks steps the target cannot support, `detail: "outline"` drops the per-step depth
6. `explore_architecture` — the Studio's Architecture Engineering engine: a workload profile and/or an example workload in, per decision record the chosen approach, the rule that chose it and why each alternative lost; `include_cost` adds the same decisions' cost at scale from the Cost-Efficient Design engine (`src/lib/ced/`); `demand` (a monthly demand mix) adds the fit of the six reference architectures from the Scale-Appropriate Architecture model (`src/lib/scalability/`)
7. `check_architecture` — a Studio architecture model in, the fail-closed parser's static findings out (security apart from design)
8. `validate_snippet` — checks a Svelte/TS snippet against v10r conventions (runes, component-first, tokens, Valibot); returns line-numbered findings with fixes — call it in a loop until clean

## Registration

There is deliberately no committed project-scope `.mcp.json`. Inside this repo the tools are redundant — Read and Grep reach the same files — so the server is registered at **user scope**, where it earns its keep: querying v10r patterns from *other* projects. Substitute your own clone path for the mount:

```bash
claude mcp add --scope user --transport stdio v10r-patterns -- \
  podman run -i --rm --network=none -v /home/ad/dev/v10r:/v10r:ro \
  docker.io/oven/bun:1.4.5 bun /v10r/mcp/server.ts
```

No clone at all? The same nine tools are served over HTTP at `POST https://www.v10r.dev/api/mcp/public` — no podman, no mount, no setup.

Retrieval quality and token cost are measured, not assumed: `bun run mcp:bench` (see
[`../pattern-library/bench/`](../pattern-library/bench/)) reports relevance on two labelled query
sets, response sizes, latency and the cost of scripted agent workflows; `--compare
pattern-library/bench/baseline.json` diffs against the pre-optimization baseline.

## Testing

```bash
podman run --rm -v <repo>:/v10r:ro docker.io/oven/bun:1.4.5 bun test /v10r/mcp/       # units
podman run --rm -v <repo>:/v10r:ro docker.io/oven/bun:1.4.5 bun /v10r/mcp/smoke.ts    # e2e handshake
podman run --rm -v <repo>:/v10r:ro docker.io/oven/bun:1.4.5 bun /v10r/pattern-library/validate.ts
```

Vitest/svelte-check don't sweep `mcp/` (tests use `bun:test`); Biome does — keep its style (it skips the generated bundle). `src/lib/server/mcp/sdk-interop.test.ts` (in `bun run validate`) also drives `server.ts`, `stdio-server.ts` and `server.bundle.js` through the official SDK v2 stdio client in `legacy`, `auto` and `pin` mode. Conformance runs against the hosted endpoint (`bun run mcp:conformance`, see `docs/blueprint/architecture/hosted-mcp.md`); both transports build their server with `tool-server.ts`.

After changing anything the stdio server imports, run `bun run mcp:bundle:build` and commit the bundle.

## Adding a pattern

Pick a tier first. A **light** record is an index row: pointers to docs/code/showcase, empty `invariants`/`emulation_notes` (the validator rejects depth on light records). A **deep** record is a full emulation card: `invariants` and `emulation_notes` are required — curate them from the pattern's docs; they are the value the raw repo can't provide. Add the record to `registry.json` (copy a same-tier sibling's shape; `category` must be one of the root `categories[]` ids) and grade it honestly: `maturity: "proven"` needs at least one `tests`/`showcases` ref plus a `verifiedAt` date (and ideally `verifiedSha`); no proof surface yet means `"implemented"`, design-only means `"planned"`. Then run `bun run patterns:validate` — it fails on any missing path, unregistered showcase route, malformed field, tier violation, maturity/proof contradiction, or dependency cycle. Finally run `bun run patterns:build` (or the full `vr ref` chain) to regenerate the README Pattern Index and the `docs/pattern-library/` pages, and commit them with the registry change.

## Also served over HTTP (read-only)

This same curated registry is also exposed read-only at `POST /api/mcp/public` — no bearer token, same nine tools, no mutation path. It's a separate hosted trust surface built on the same SDK bridge, not a change to anything in this directory: the local stdio server described above is unchanged, remains read-only, and keeps running exactly as documented — ephemeral container, network-isolated, repo mounted `:ro`. There is also a separate, unrelated private admin MCP (`/api/mcp/admin`, bearer-gated, demo-state tools only) that has nothing to do with the pattern registry. Full detail: [docs/blueprint/architecture/hosted-mcp.md](../docs/blueprint/architecture/hosted-mcp.md).

## Constraints worth knowing

- Tool definitions deliberately omit `outputSchema`/`title`/`annotations` — a live Claude Code bug silently drops a server's entire tool list when any tool carries them. `smoke.ts` guards this. Whether the bug is fixed is checked locally with `scripts/mcp/claude-code-compat/check.sh` ([runbook](../docs/blueprint/architecture/mcp-evolution/claude-code-compat.md)) before either field is added.
- The container has no `node_modules`, so `server.ts` runs the bundle, never the source. `tool-server.ts` imports only the SDK and `../pattern-library/query.ts` (pinned by `http.boundary.gate.test.ts`): the hosted transport imports it too.
- The SDK pins one protocol era per stdio connection, decided by the opening message; a client that wants the other era opens a new connection.
- Tool results are text-only markdown, never `structuredContent` — E2E dogfooding found that when both are present, Claude Code shows the model *only* the structured payload and hides the text body (`get_file_excerpt` came through as bare metadata, no code). Don't re-add `structuredContent`. (The one deliberate exception is hosted-only: `explore_patterns`, the MCP App, whose JSON carries the whole answer — docs/blueprint/ai/mcp-apps.md.)
- All logging goes to stderr; stdout is protocol-only. The process exits on stdin EOF or SIGTERM/SIGINT — Claude Code has a known issue leaving child processes orphaned otherwise.
- Every response stays well under Claude Code's 10k-token warning threshold by construction.
