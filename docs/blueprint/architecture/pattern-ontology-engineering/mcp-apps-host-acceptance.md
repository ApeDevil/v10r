# MCP Apps host acceptance — the Pattern Explorer View

A reproducible procedure for accepting the explorer View (`ui://v10r/pattern-explorer.html`, tool
`explore_patterns`) in a real MCP Apps host. Prepared in POE Slice 7; **not executed**: the real
hosts (Claude, ChatGPT) need a public URL, which means a deployment, and none is authorized. A green
build, a gated bundle (`mcp:apps:check`) and the route tests are not host verification.

What earlier runs established (see [mcp-apps.md § Host compatibility evidence](../../ai/mcp-apps.md#host-compatibility-evidence)):
the official MCP Inspector rendered the View against `bun run dev` (2026-11-24), and Claude Code uses
the tool as text. No graphical third-party host has rendered it.

## Environments

| Environment | Needs | Status in a cloud session |
|---|---|---|
| A. MCP Inspector against the dev server | `bun run dev`, network for `npx @modelcontextprotocol/inspector` | Possible where npm is reachable; the reference host, not a product host |
| B. A real host against a preview or production deployment | a deployed `https://<deployment>/api/mcp/public`, the host's custom-connector setting, `MCP_ALLOWED_ORIGINS` for browser hosts | Needs a deployment: **not authorized in Slice 7** |

## Procedure (run once per host; record every step)

1. **Identify.** Host name and version, client platform, the deployment URL and its commit SHA
   (`/api/mcp/public` answers `serverInfo` with the build), the date.
2. **Connect.** Register the endpoint as a custom connector. Expect: `tools/list` shows nine tools
   including `explore_patterns`; the host reports the tool as having an App (Inspector: Apps tab).
3. **Overview.** Ask the host to call `explore_patterns` with no arguments. Expect: the View renders the
   overview (hubs and categories), not a blank frame, and the text answer is also present.
4. **Focus.** Call it with `{"id": "multi-client-core"}`. Expect: the focus card with maturity and
   health shown apart, the record's relationships as chips.
5. **Perspectives.** Open each tab (taxonomy, composition, dependencies, evidence, adoption). Expect
   for Slice 7 semantics:
   - composition: inherited constituents labelled "inherited from …";
   - dependencies: "Built on, directly" with provenance, and `appliedBy` workflow pages for
     `pim-sheet-transform` (as absolute links on the deployment);
   - evidence: each check shows its decision label (`verifies`, `partially verifies`,
     `supports claims only`, `demonstrates (not invariant verification)`, a health state), and a
     showcase never reads as verification.
6. **Navigate.** Pick a chip. Expect: the View calls the tool again (host protocol log:
   `tools/call` → result pushed to the View) and re-renders; "open docs" asks the host to open the
   link (`openLink`), the View itself never navigates.
7. **Theme.** Switch the host between light and dark. Expect: the View follows (`applyDocumentTheme`).
8. **Isolation.** Expect: no network request from the View (its CSP lists are empty), no storage
   use, and no console errors from the View.
9. **Failure path.** Call it with `{"id": "no-such-record"}`. Expect: `isError` with `diag: not_found`,
   next actions, no `structuredContent`, and the View shows the error, not a stale record.
10. **Record.** Screenshots of steps 3, 5 (evidence tab) and 7, the protocol log, and the outcome in
    the host compatibility table of `mcp-apps.md` (one row per host and version). A host that renders
    nothing but shows the text answer is a **fallback**, recorded as such, not a pass.

## Acceptance

Accepted for a host when steps 2–9 hold on a deployment whose commit is the branch's shipped commit.
Release checklist row 27 stays open until at least one graphical product host (Claude or ChatGPT) is
recorded; the Inspector alone is reference evidence.
