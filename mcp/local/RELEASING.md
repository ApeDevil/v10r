# Releasing v10r-patterns-local

How a release of the offline package leaves this repository. The source stays here; releases go to a
separate public repository that holds nothing but GitHub Releases, so this repository needs no Git
tags. Nothing in this file has been done yet: every step marked **owner** waits for ApeDevil.

## What a release is

`bun run mcp:local:build` writes `mcp/local/dist/release/`, the exact asset set:

| Asset | Made by |
|---|---|
| `v10r-patterns-local-<version>.tgz` | the build (reproducible: sorted entries, zero mtimes and owners, `gzip -n`) |
| `integrity.json` | the build: size and SHA-256 of every file in the archive, the snapshot digest, the tools |
| `SHA256SUMS` | the build: SHA-256 of the archive and of `integrity.json` |
| `integrity.json.sig` | the owner's `ssh-keygen -Y sign`, never the build |

The launcher installs only a release whose `integrity.json` is signed by a key the user trusted with
`launcher.mjs trust`, and whose files match it. Updates are explicit (`install`), forward only, and
reversible (`rollback`).

## Trust anchor (owner, once)

1. Pick an Ed25519 SSH key used only for releases (`ssh-keygen -t ed25519 -C v10r-patterns-local`).
   Keep the private key off cloud sessions and out of every repository.
2. Commit `mcp/local/allowed_signers` with one line:
   `release@v10r.dev namespaces="v10r-patterns-local" ssh-ed25519 AAAA…`
3. Publish the fingerprint (`ssh-keygen -lf <key>.pub`) in a second place the distribution repository
   cannot change: add the key as a **signing key** on the GitHub account, and name the fingerprint in
   this repository's `mcp/local/README.md`. Users confirm one against the other with `trust`.

A new key later means a new `allowed_signers` commit, a new published fingerprint and users running
`trust` again. A lost or leaked key is announced in both places; no automatic revocation exists.

## Distribution repository (owner, once)

Create a public repository (for example `ApeDevil/v10r-patterns-local`) with only a `README.md`
pointing to `https://github.com/ApeDevil/v10r` for the source, the guide and the trust anchor. Its
releases are the download host. Tags live only there.

## Each release

1. In this repository, on `main`: set the version in `mcp/local/package.json`, run
   `bun run mcp:local:build --record` and commit `mcp/local/release.json` (it records the integrity
   digest the signature must cover). `bun run mcp:local:check` must report that the release reproduces.
2. **Owner**, on a machine that holds the release key:
   `ssh-keygen -Y sign -f <release key> -n v10r-patterns-local mcp/local/dist/release/integrity.json`
   and cross-check it with
   `ssh-keygen -Y verify -f mcp/local/allowed_signers -I release@v10r.dev -n v10r-patterns-local -s integrity.json.sig < integrity.json`.
3. **Owner:** create a release `v<version>` in the distribution repository and upload the four assets.
   Name in the release notes: the source commit, the registry snapshot digest, the `integrity.json`
   SHA-256 from `release.json`, and the signer fingerprint.
4. **Owner acceptance:** on a clean machine, download the assets, `trust` from the v10r repository's
   `allowed_signers` with the published fingerprint, `install`, register with one client and ask it
   one question. Then `status` should show the release as verified and signed by that fingerprint.

## Rehearsal (no real key)

`bun run mcp:local:rehearse` runs the whole chain with temporary keys and deletes them: build and
stage, sign with `ssh-keygen`, cross-check with `ssh-keygen -Y verify`, `trust` (and a refused wrong
fingerprint), refusals of an altered package, a missing signature, an invalid signature and an untrusted
signer, install, then an offline stdio session (network removed with `unshare -rn` where the kernel
allows it): `tools/list` and three tool calls. With `claude` or `codex` on `PATH` (or `--claude` /
`--codex <path>`) it also registers the launcher in a throwaway, credential-free configuration of each
client: Claude Code's `claude mcp list` must connect; Codex's `app-server` must list the nine tools
and answer `mcpServer/tool/call` without a model turn. It needs OpenSSH 8.2 or newer and is not part
of `validate`; `mcp/local/*.test.ts` (in `test:mcp`) covers the same rules without OpenSSH.

What the rehearsal does not show: a model choosing and calling a tool in Claude Code or Codex (that
needs an account), Claude Desktop, VS Code and Cursor, Windows and macOS.
