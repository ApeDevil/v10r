# What a blank project lacks

True for every Foundations record whose code is taken from v10r. None of the cards says it.

- **SvelteKit 3.** The code imports `Handle` and `sequence` from `@sveltejs/kit/hooks`, `defineParams` from
  `@sveltejs/kit/params` and `browser` from `$app/env`; the options live in `sveltekit({ … })` in `vite.config.ts`.
  On SvelteKit 2 these are other names.
- **The `#lib` alias.** Add `"imports": { "#lib/*": "./src/lib/*" }` to `package.json`. `$lib` is not there.
- **`@types/node`** as a dev dependency as soon as server code imports `node:` modules.
- **`ORIGIN`** in the environment with `adapter-node`. Unset, the app believes it is on `https:`, so same-origin
  comparisons refuse its own forms over plain `http:`, and canonical addresses are wrong.
- **Paths arrive percent-encoded.** `event.url.pathname` is raw, the router matches the decoded path: `/%61dmin` reaches
  `/admin`. Decide by `event.route.id`, or decode first; never by a raw prefix.
