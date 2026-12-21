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

Node.js 22 or newer (Bun also runs it). No `npm install`: the package has no dependencies. The launcher
checks signatures itself; OpenSSH is needed only to cross-check one by hand.

| File | What it is |
|---|---|
| `server.mjs` | The MCP server and its snapshot, one file (about 8 MB) |
| `launcher.mjs` | Verifies a release, installs it, starts it, rolls it back (Node built-ins only) |
| `integrity.json` | Size and SHA-256 of every other file, the snapshot digest and the tool list |
| `integrity.json.sig` | The publisher's SSH signature over `integrity.json` (a separate release asset) |
| `package.json`, `README.md` | Identity and this guide |

## Verify and install

A release is published as `v10r-patterns-local-<version>.tgz`, `integrity.json`, `integrity.json.sig`
and `SHA256SUMS`. `integrity.json` lists the size and SHA-256 of every file in the archive; the
signature proves who published that list.

**1. Trust the publisher, once.** Get the publisher's `allowed_signers` file and, separately, its key
fingerprint (`SHA256:…`) from a source the download host cannot change: the v10r repository
(`mcp/local/allowed_signers`) and the publisher's GitHub signing keys. Then:

```bash
node launcher.mjs trust allowed_signers --fingerprint SHA256:<fingerprint>
```

`trust` refuses the file unless every key in it is confirmed by a `--fingerprint` you typed. A signer
file that arrives inside a download is never used.

**2. Install.** Unpack the archive, then in the unpacked release:

```bash
node launcher.mjs install . --signature ../integrity.json.sig
```

`install` refuses the release unless `integrity.json` carries a valid signature by a trusted key
(namespace `v10r-patterns-local`), and every file matches its recorded size and digest, with no extra
file. `--expect <sha256 of integrity.json>` pins one exact release on top. It copies the release into
the store (`~/.v10r-patterns`, or `--home <dir>`, or `$V10R_PATTERNS_HOME`), checks the copy again and
prints the command to register. `verify` runs the same checks without installing.

To cross-check a signature with OpenSSH 8.2 or newer (`namespaces="v10r-patterns-local"` lines work too):

```bash
ssh-keygen -Y verify -f allowed_signers -I <principal> -n v10r-patterns-local -s integrity.json.sig < integrity.json
```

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

- **Update:** updates are never automatic. Install the newer release the same way; it must be
  signed by a trusted key. A version older than the current one is refused, and so is a different
  release reusing an installed version number. The store keeps the three newest releases.
- **Change of publisher key:** run `trust` again with the new file and fingerprint(s); it replaces the
  trusted set. Installed releases keep serving; the next `install` needs the new key.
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

- The signer's fingerprint reaches you over a channel the download host cannot change. A key or
  digest that only comes with the download proves the files arrived intact, not who made them.
- Signatures are Ed25519 in OpenSSH's `SSHSIG` format, checked with Node's built-in crypto.
- The launcher and the store are yours: anyone who can write to them can change what runs. The start
  check catches later changes to an installed release, not an attacker with your account.
- Answers are as correct as the published v10r registry at the snapshot; the server adds nothing.
