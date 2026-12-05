# MCP Apps test host

`host.ts` is a minimal MCP Apps host for browser specs, built from the official packages only:
an MCP `Client` over Streamable HTTP, the View in a sandboxed iframe, and the `AppBridge`
speaking the MCP Apps protocol to it. A spec bundles it with `bun build` and loads it into a page
on the dev server's origin. It records what the View asks of the host on `window.mcpAppsHost`.
Used by `portable-experiences.spec.ts`.
