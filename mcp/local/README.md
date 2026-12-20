# v10r-patterns-local

An offline, read-only copy of the v10r pattern library as a stdio MCP server. It answers the nine
public pattern tools exactly as the hosted endpoint `https://www.v10r.dev/api/mcp/public` does, from a
snapshot bundled into `server.mjs`. Nothing is fetched while it runs: no network, no credentials, no
telemetry, no account. Private and administrator tools and data are not in the package.

Tools: `search_patterns`, `get_pattern`, `get_file_excerpt`, `trace_capability`,
`recommend_emulation_plan`, `explore_patterns`, `explore_architecture`, `check_architecture`,
`validate_snippet`. The server's `instructions` and every result's `_meta` name the registry snapshot,
so an agent can tell how fresh its answers are.

## Requirements

Node.js 22 or newer (Bun also runs it). No `npm install`: the package has no dependencies.

| File | What it is |
|---|---|
| `server.mjs` | The MCP server and its snapshot, one file (about 8 MB) |
| `launcher.mjs` | Verifies a release, installs it, starts it, rolls it back (Node built-ins only) |
| `integrity.json` | Size and SHA-256 of every other file, the snapshot digest and the tool list |
| `package.json`, `README.md` | Identity and this guide |

## Verify and install

Every release publishes one **trusted integrity digest**: the SHA-256 of its `integrity.json`. Take it
from a source other than the download itself (the release page and the repository's
`mcp/local/release.json` at the release's commit). Then, in the unpacked release:

```bash
node launcher.mjs install . --expect <trusted integrity digest>
```

`install` refuses the release unless `integrity.json` has exactly that digest and every file matches
its recorded size and digest, with no extra file. It copies the release into the store
(`~/.v10r-patterns`, or `--home <dir>`, or `$V10R_PATTERNS_HOME`), checks the copy again and prints the
command to register. To check a release without installing it: `node launcher.mjs verify . --expect <digest>`.

## Register with a client

Every client starts the same command: `node <store>/launcher.mjs` (on Windows the store is
`%USERPROFILE%\.v10r-patterns`). Use an absolute path; clients do not expand `~`.

| Client | Registration |
|---|---|
| Claude Code | `claude mcp add --scope user --transport stdio v10r-patterns -- node /home/you/.v10r-patterns/launcher.mjs` |
| Claude Desktop | `claude_desktop_config.json`: `"mcpServers": { "v10r-patterns": { "command": "node", "args": ["/home/you/.v10r-patterns/launcher.mjs"] } }` |
| Codex (CLI and IDE extension) | `codex mcp add v10r-patterns -- node /home/you/.v10r-patterns/launcher.mjs`, or `~/.codex/config.toml`: `[mcp_servers.v10r-patterns]` with `command = "node"` and `args = ["/home/you/.v10r-patterns/launcher.mjs"]` |
| VS Code (Copilot) | `.vscode/mcp.json`: `"servers": { "v10r-patterns": { "type": "stdio", "command": "node", "args": ["/home/you/.v10r-patterns/launcher.mjs"] } }` |
| Cursor | `~/.cursor/mcp.json`: `"mcpServers": { "v10r-patterns": { "command": "node", "args": ["/home/you/.v10r-patterns/launcher.mjs"] } }` |

These entries follow each client's documentation; they have not been tried in a live client.

**Not supported:** ChatGPT on the web, Claude on the web and on phones, and any client that only
connects to remote servers. They cannot start a local process; use the hosted endpoint there. The
interactive `explore_patterns` view (an MCP App) exists only on the hosted endpoint; here the tool
answers in text.

## Update, tamper and roll back

- **Update:** install the newer release the same way. The store keeps the three newest releases.
- **Tamper:** each start verifies the current release against the digest recorded at install. A
  changed, missing or added file is refused, the reason goes to stderr, and the newest earlier release
  that still verifies is served instead. If none verifies, the server does not start.
- **Roll back:** `node <store>/launcher.mjs rollback` makes the previous release that verifies current.
- **Status:** `node <store>/launcher.mjs status` lists the releases, marks the current one and whether
  each verifies.

A stale snapshot keeps working offline; it never expires. Its age is the snapshot digest in the answers.

## Without the store

`node server.mjs` serves directly. Verify first with `launcher.mjs verify`. To confine it further,
Node's permission model works: `node --permission --allow-fs-read=<path>/server.mjs <path>/server.mjs`
lets it read nothing but itself and start no process or worker.

## Trust assumptions

- The trusted integrity digest reaches you over a channel the download host cannot change. A digest
  that only comes with the download proves the files arrived intact, not who made them.
- The launcher and the store are yours: anyone who can write to them can change what runs. The start
  check catches later changes to an installed release, not an attacker with your account.
- Answers are as correct as the published v10r registry at the snapshot; the server adds nothing.
