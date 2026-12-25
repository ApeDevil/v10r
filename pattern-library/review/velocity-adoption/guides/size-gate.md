# Keep a heavy library out, and notice when it returns: adoption guide

For `heavy-dependency-quarantine` and `performance-budget-ratchet`. No package is needed.

**Core files**: from `scripts/perf/snapshot.ts` (large, mostly SvelteKit) only the walk over static imports and the gzip sum;
`src/lib/server/perf/budgets.json` for the shape of ceilings and targets. `AppShell.svelte` and `runtime.md` can be skipped.

**The library**

1. `await import('./vendor/chart')` inside the click handler. A second static import anywhere brings the library back for everyone.
2. The import can fail. Catch it and say so where the panel would be; a later click tries again.
3. The card's "warm it at idle" downloads the library for every reader. Leave it out when unused bytes are the problem.

**The measurement**

4. Start from the pages, not from a list: every built `.html`. Take its module scripts and `modulepreload` links and follow static imports.
   Vite's manifest can leave out a page whose script only imports common code; the HTML is always there.
5. `import()` is not followed, so code that imports the library while the page loads escapes the walk. Look for it too, or load the page once in a
   browser and see what it asks for.
6. The build must say what it is. `vite build --mode development` still sets `isProduction`, so record both in a small plugin:

```ts
configResolved(config) { record = { mode: config.mode, production: config.isProduction }; },
generateBundle() { this.emitFile({ type: 'asset', fileName: 'build.json', source: JSON.stringify(record) }); },
```

   v10r checks `NODE_ENV` of the measuring script instead and would accept a development build.
7. No build, no record or another mode: no verdict, exit code 1. A failed build leaves the old output there.

**The limits**

8. Above a ceiling fails and names what grew. Above a target is said and passes. A page without a ceiling fails; so does a ceiling without a page.
9. "A few percent above today" is 40 bytes on a small site and trips on every edit. Put the ceiling between a day's work and the smallest library
   you want to catch: here 1.3 KB today, 53 KB for the library, a ceiling of 4 to 7 KB.
10. A ceiling is raised only as a decision of its own, not in the change that broke it.

**Added from the retest, not tried by a worker again**: delete the old build record when a build starts, so that a failed build leaves none. To see an
`import()` that runs while the page loads without a browser, one worker ran the built page in `jsdom` with `node --experimental-vm-modules`.
