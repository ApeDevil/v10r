# Needs given to the workers

Written and committed before the first trial. A worker sees its own need and never the checks. The first four are plain TypeScript modules on Node 22 with no
web framework, no server and no network; the checks import `dist/index.js` after `npm run build`. The last two start from a small Vite project.

## shared-cache

Records `hierarchical-cache`, `stale-while-revalidate` and `singleflight`.

A read cache for a service that runs as several processes. They share one key-value store over the network. `src/index.ts` exports
`openCache({ store, now?, keepAlive?, maxInMemory? })` and the type of the store:

    interface Store {
      get(key: string): Promise<string | null>;
      set(key: string, value: string, options: { expiresInSeconds: number; onlyIfAbsent?: boolean }): Promise<boolean>;
      // false: onlyIfAbsent was set and the key exists
      delete(key: string): Promise<void>;
    }

`store` may be null: then the process works alone. `now()` gives epoch milliseconds (default `Date.now`); every age is measured with it.
`keepAlive(promise)` is the host's way to let work finish after the answer went out; without it the host may freeze the process. `maxInMemory` is
the most values this process remembers (default 500). The cache has one method:

`read(policy, { input, owner? }, compute, { signal? }?)` → `{ value, stale, from }`, `from` being `memory`, `store` or `origin`

- `policy` is `{ name, freshSeconds, staleSeconds?, belongsTo: 'everyone' | 'owner', computeTimeoutMs? }`. `compute(signal)` calculates the value.
- `input` is any JSON value. Different inputs, owners or policies never share a value. The order of properties makes no difference.
- `belongsTo: 'owner'` without an owner, and `'everyone'` with one, reject before anything is calculated.
- A fresh value is returned without calculating. `freshSeconds` may vary by up to a tenth, and values written together must not all age together.
- Older than that, but within `staleSeconds` more: the old value is returned at once and renewed behind the answer, by one process, not by all.
  If that fails, readers keep getting the old value until the window ends. Without `staleSeconds` no old value is ever returned.
- Nothing usable: it is calculated. Equal reads at the same time in one process calculate once. When it fails, all of them reject, and the next
  read tries again.
- `signal` ends the wait of that one reader, never the others'. `computeTimeoutMs` (default 10 seconds) ends a calculation that hangs.
- The store may be down, answer nonsense or not answer at all. A reader then still gets a value, at most two seconds later than without a store.

## expensive-exports

Record `bounded-work-coalescing`.

A server renders documents to PDF on request. One rendering takes a processor core for seconds and much memory. `src/index.ts` exports
`openExports({ maxRunning, render })`, with `render(job, signal): Promise<Uint8Array>` given by the caller and
`job = { owner: string, document: string, revision: number, options: object }`. The result has:

- `request(job, signal?)` → the bytes. When a rendering of exactly this job is running, the request joins it. The order of properties in
  `options` makes no difference. Two owners never share a rendering, even of the same document.
- When `maxRunning` renderings are running and none can be joined, the request rejects at once with an `Error` whose `kind` is `busy`.
  Nothing waits in line. `render` is not called.
- `signal` ends the wait of one request and rejects it with the signal's reason; others go on. When nobody waits any more, the signal given
  to `render` aborts. A rendering that has been told to stop is never joined, and counts as running until it really ends.
- A failed rendering rejects every request that waited for it. The next request starts again. Nothing is remembered after a rendering ends.
- `running` → how many renderings run now

## dependency-guard

Records `resilience-policy` and `deadline-propagation`.

A server answers a request by calling several outside vendors, any of which can be slow, down or overloaded. `src/index.ts` exports
`openGuard({ vendors })`. `vendors` maps a name to `{ maxRunning, maxWaiting, failuresToStop, withinMs, stopForMs }`.
`guard.start(totalMs)` begins one request and returns:

- `remainingMs()`
- `call(vendor, work, options)`, where `work(signal, attempt)` calls the vendor (`attempt` counts from 0) and `options` is
  `{ importance: 'needed' | 'optional', repeatable?: boolean, attempts?, attemptMs?, keepMs? }`

Rules:

- However the calls behave, waiting for them ends when `totalMs` is over. A call that has no time left does not start.
  `keepMs` is the time that must be left for the request after this call.
- Only `repeatable` work is tried again, up to `attempts` times, each attempt at most `attemptMs`, with a pause between them.
  Servers that failed together must not return together.
- At most `maxRunning` pieces of work run at a vendor at once, also when work ignores its signal; `maxWaiting` more calls may wait.
  When a vendor is more than half full (running and waiting against both limits), `optional` calls are refused; `needed` ones are not.
- After `failuresToStop` failures within `withinMs` the vendor is not called for `stopForMs`, then it is again. Other vendors are not affected.
- A vendor's error with `retryAfterMs` stops that vendor for this time at once. An error with `callerFault: true` says nothing about the
  vendor: it does not count and is not tried again.
- What the guard decides rejects with an `Error` that has a `kind`: `late` (time is over), `busy` (full), `shed` (optional and refused) or
  `stopped` (the vendor is not called now). Everything else is the vendor's own error, unchanged.
- Nothing the abandoned work does later may disturb the process.

## answer-first

Records `critical-path-deferred-tail` and `latency-tracing`.

The request handler of an order service, without a framework. `src/index.ts` exports `createApp(parts)`, which returns
`handle(request: Request): Promise<Response>`. `parts` is given by the caller:

    saveOrder(order: { id: string; item: string }): Promise<void>;
    loadOrder(id: string): Promise<{ id: string; item: string } | null>;
    lookups: { name: string; run(id: string): Promise<unknown> }[];   // independent of each other
    effects: { name: string; run(order: { id: string; item: string }): Promise<void> }[];   // mail, search index, statistics
    isStaff(request: Request): Promise<boolean | undefined>;
    keepAlive(promise: Promise<unknown>): void;   // lets work finish after the answer went out; without it the host freezes the process
    log(line: string): void;

- `POST /orders` with JSON `{ id, item }`, both non-empty texts → 201 and the order, once it is saved. The effects run for a saved order and never hold
  up the answer. An effect that fails is logged with its name, does not hinder the others, and never reaches the customer or the process.
  A log line never holds the customer's texts.
- Anything else in the body → 400. If saving fails → 500 without details, and no effect runs.
- `GET /orders/<id>` → 200 and `{ order, lookups: { <name>: <result> } }`, or 404. A lookup that fails is `null`.
- `GET /catalog` → 200 and `{ "items": [] }` with `Cache-Control: public, s-maxage=60`
- Every answer, also errors and unknown addresses (404), has a `Server-Timing` header with `total`. Staff also see each step (`save`, `load`, one per lookup)
  and `unattributed`, the time no step explains. Nobody else learns that steps exist. The header stays valid and below 8 KB whatever lookups are named.

## busy-page

Records `main-thread-budget` and `idle-work`.

A page to look into log files, without a framework. The project is a Vite app with `index.html` and `src/main.ts`; it is judged after
`npm run build`, on a slow device. The page has:

- `<input type="file" id="file">`: the reader picks a text file (UTF-8, up to 40 MB). `#result` then holds JSON
  `{ "lines", "words", "distinct", "top" }`: number of lines, of words and of different words, and the 10 most frequent as `[word, count]`, most
  frequent first, equal counts by code unit order. A word is a run of characters that are not white space, compared as written. A last line break starts no new line; an empty file has 0 lines.
- `<input id="search">`: whatever is typed appears in `#echo` at once, also while a file is being counted
- `<button id="cancel">` ends the counting; nothing goes on in the background and `#result` stays empty. Picking another file also ends the one before: only the last
  file's result ever appears.
- `#status` (`role="status"`) says in words that it counts, is done, was cancelled or failed. Bytes that are not UTF-8 are a failure. Nothing counts for ever.
- A file of a few KB is counted without starting a worker.
- The glossary, `public/glossary.json` (an object, word to explanation), is loaded once the page is usable and has nothing to do, so that `#meaning` shows the
  explanation of the word in `#search` (or nothing). It is loaded once. The page works without it, and when the browser never says that it is idle or
  cannot say it, the glossary comes all the same.

## size-gate

Records `heavy-dependency-quarantine` and `performance-budget-ratchet`.

A small Vite site with three pages, `index.html`, `article.html` and `map.html`. Each loads `src/shell.ts`, which opens a chart panel (`#open-chart` → `#chart`)
that few readers use. Every page pays for the chart library `src/vendor/chart.ts`, and nobody noticed.

- Change the site so that readers who do not open the panel do not download the library. The panel still works on every page, and says so in `#chart` when the
  library cannot be loaded. `src/vendor/chart.ts` itself stays as it is.
- Add `npm run size`, run after `npm run build`. It measures the compressed JavaScript a reader downloads before doing anything, and prints one JSON object as its
  last line: `{ "ok": boolean, "shared": KB, "pages": { "index", "article", "map" }, "problems": [text, ...] }`. `shared` is what every page pays; a page's number includes it.
- `sizes.json` holds the limits: `{ "ceilings": { "shared": KB, "pages": {...} }, "targets": { same shape } }`. Above a ceiling the command fails (exit code 1) and
  names what grew. Above a target it still succeeds, and says so in `problems`. A page without a ceiling fails.
- It fails, and gives no verdict, when there is no build or the build is not a production build (`npx vite build --mode development`).
- Commit limits that hold today, let ordinary work pass and catch the chart library coming back.
