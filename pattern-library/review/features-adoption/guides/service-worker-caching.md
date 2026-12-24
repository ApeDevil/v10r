# Service-worker caching: adoption guide

Read `blank-project.md` first. No package. Take `src/lib/pwa/sw-policy.ts` whole and `src/service-worker/index.ts` without push, icons and `FLUSH`.

**What the card leaves out**

| What | Why |
|---|---|
| `src/routes/offline/+page.svelte` and `+page.ts` (`prerender = true`) | The page the worker stores. Without scripts: `csr = false` |
| `src/service-worker/tsconfig.json`, and `"exclude": ["src/service-worker"]` in the root one | Worker types and page types exclude each other |
| `paths: { relative: false }` in `sveltekit({ … })` | The page is shown at any depth. With relative addresses it has no styles below `/a/b/` |
| Links inside the app | They are not page loads, so the worker cannot answer them. Offline, SvelteKit shows "500". Put `data-sveltekit-reload` on `<body>`, or handle it in `+error.svelte` |
| `Cache-Control: private, no-store` on pages for one visitor | The contract covers the worker's cache, not the browser's own |

**Kill switch from the build environment**, in `vite.config.ts`; the library edits a constant instead:

```ts
const kill = process.env.KILL_SWITCH === 'true';
export default defineConfig({
	define: { KILL_SWITCH: JSON.stringify(kill) },
	plugins: [sveltekit({ adapter: adapter(), paths: { relative: false }, serviceWorker: { register: !kill } })],
});
```

`register: false` matters: otherwise every page of the kill release installs the worker again. The file is still built, and browsers that have the
worker fetch it. Declare `KILL_SWITCH` in a `.d.ts` beside the worker.

**Must hold**

1. Install stores the offline page and the hashed files its HTML names, nothing else. Fetch the page with `cache: 'reload'`.
2. Navigations go to the network; only a failed connection shows the offline page. A 404 or 500 of the server is shown as it is.
3. Only `/_app/immutable/` is answered from the cache. `/api/`, `__data.json` and pages are never intercepted or stored.
4. No `skipWaiting()` on install: open tabs keep their worker. Only the kill release takes over at once: delete all caches, unregister, reload the tabs.
5. Test with the server stopped. The first visit is not yet under the worker; reload once before you judge.

`mayCache` refuses answers with `Set-Cookie`, but browsers hide that header from workers: rely on the short list of rule 3.

**Added from the retest, not tried by a worker again**

- `vite.config.ts` above reads `process.env`, so `@types/node` is needed.
- With the exclude, `npm run check` no longer looks at the worker. Add `tsc --noEmit -p src/service-worker`.
- The visit after a kill release is still answered by the old worker. Chromium removed it about three seconds later; a test must poll.
- To rehearse with a broken worker, build one. A file changed by hand in `build/` is sent with its old length.
- `adapter-node` sends `/service-worker.js` without `Cache-Control`. Browsers check it anyway; a CDN in front needs `no-cache`.
