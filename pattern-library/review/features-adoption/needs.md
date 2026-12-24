# Needs given to the workers

Written before the first trial. A worker sees its own need and never the checks.

## markdown-editor

A page `/` with a standalone Markdown editor for one note: no desk, no panels, no app shell, no accounts. A text area
labelled "Source", and beside it a region labelled "Preview" that shows the text as the server renders it, while the
author types. The buttons are "Save" and "Publish"; Ctrl+S saves too. "Publish" asks first: a button
"Confirm publish" does it, a button "Cancel" does not. An element with `role="status"` says exactly "Saved", "Unsaved"
or "Saving". A failed save says so in an element with `role="alert"`, loses no text and can be tried again.
Leaving with unsaved text asks first. The published note is the page `/note`, 404 until there is one.
`GET /api/note` answers `{ markdown, revision }`. `POST /api/note` `{ markdown }` saves a new revision (201,
`{ revision }`). `GET /api/note/revisions` answers `[{ revision, markdown }]`, oldest first. The app starts with
revision 1, `# First note`. Kept in memory. Authors are not trusted with HTML or scripts.

## desk-workspace

A workspace of movable panels on a page of its own, with no app shell around it and no accounts. Three kinds of
panel: "Notes" (a text area labelled "Note"), "Preview" (shows the text of the note as it is typed) and "Log" (any
text). At the start Notes is on the left and Preview on the right. Panels are tabs (`role="tab"`, named after the
panel); each has a button "Close <name>". The buttons "Open Notes", "Open Preview" and "Open Log" open that panel or
bring it to the front, and "Split right" moves the focused panel into a new pane at the right of its own when that pane has
another tab. Panes are resized with a `role="separator"`, by pointer and by arrow keys. The visible content of a panel
carries `data-panel="notes"`, `"preview"` or `"log"`; the one focused panel also carries `data-focused="true"`. The
arrangement survives a reload, kept in the browser. On a phone one panel is shown at a time and all stay reachable
with the same three buttons. `/two` shows two independent workspaces, inside elements with `data-workspace="a"` and
`data-workspace="b"`.

## job-scheduling

Scheduled work for a small service, without a page. The jobs, in the order they run: `collect` (every day; takes about
400 ms), `flaky` (every day; always throws `new Error('upstream down')`), `summarise` (every day; needs what
`collect` made that day), `cleanup` (Mondays). `import` (every day) takes long and has a schedule of its own, outside the common
run. An outside clock calls `GET /api/cron/due` once a day for everything that is due, and `GET /api/cron/<job>` for
one job, both with `Authorization: Bearer <CRON_SECRET>`; the secret is an environment variable. For tests,
`?day=2026-12-21` sets the day of either call. `due` answers `{ results: [{ job, status }] }`, one job `{ job, status }`;
status is `success`, `failure` or `skipped`. The clock may call twice, also at the same time; a job never overlaps
itself. `GET /api/runs`, same secret, answers every run that ended, `[{ job, status, error }]`, oldest first.
On a host without an outside clock, `SCHEDULER_INTERVAL_MS=500` makes the app run the jobs itself, `import` included, each
time that many milliseconds pass. No database here: keep the state in memory, behind the boundary a database would have.

## multi-source-aggregation

One search over four catalogues of uneven reliability. `GET /api/search?q=…` answers
`{ results: [{ title, source }], coverage: [{ source, status, manualUrl, count }] }`, with one coverage row for each
catalogue, always. `alpha`, `beta` and `gamma` have an API: `GET <base>/search?q=…` answers
`{ "items": [{ "title": "…" }] }`; the bases are the environment variables `ALPHA_URL`, `BETA_URL` and `GAMMA_URL`.
`delta` has none: people search it by hand. The page for a search by hand is
`https://<catalogue>.example/find?q=…`. Status is `ok`, `timed_out`, `unavailable`, `quota_exhausted` or `manual_only`.
The answer comes within 3 seconds, whatever the catalogues do. Each allows `DAILY_QUOTA` calls a day (environment
variable, 100 when unset). An answer may be reused for the same search; a catalogue that keeps failing is left alone for a while.
No page, no accounts, no Redis, no database.

## node-graph-layout

A page `/` that draws how the packages of a project depend on each other, as a layered graph from top to bottom in SVG:
`app` needs `ui`, `api` and `auth`; `ui` needs `theme`; `api` needs `db` and `auth`; `auth` needs `db`; `db` needs
`driver`; `theme` and `driver` need nothing. A package is above everything it needs. The drawing has the accessible
name "Package graph". Every node carries `data-node="<package>"` and shows its name, every edge carries
`data-edge="<package>-><needed>"`. A node can be chosen by click or keyboard (Enter); an element
with `role="status"` then names the package and what it needs. Light and dark follow the operating system. It works on a phone.
`/?data=empty` draws an empty project and `/?data=cycle` one where `a` needs `b` and `b` needs `a`: both say in words what is the matter.

## service-worker-caching

An app with the pages `/` and `/about`, each with an `h1` and a link to the other. `/` greets the visitor with the value
of the cookie `name` ("Hello Ada"). `GET /api/time` answers `{ now }`. Make it survive a lost connection: after one
visit, opening any page offline shows a page with the `h1` "You are offline", with its own styles (white text on
`rgb(20, 40, 60)`). A page or an answer meant for one visitor must never be stored in the browser's caches. The hashed
build files are reused from the cache. A new release never takes over open tabs by itself. If a broken worker was
shipped, building with `KILL_SWITCH=true npm run build` makes a release that removes the worker and its caches from every
browser that visits again.
