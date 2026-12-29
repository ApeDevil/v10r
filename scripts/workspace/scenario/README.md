# The whole workspace scenario, end to end

Does a person's work stay in their folder, survive what goes wrong, and move between places unchanged?
Answer of 29 December 2026 for piece #613 of Adaptive Workspace & Resources (#597), on the production build.

**Result.** Yes, in desktop Chrome on Linux, for text, sheets, CSV and records. One leak was found and closed here:
Chrome wrote the text of an open sheet cell into its own profile. What nobody tried is under [Not tried](#not-tried).

## One run through real windows

[`probe.ts`](probe.ts) drives Chrome 159 on a virtual screen with the real folder dialog, the real permission questions, a
real folder on disk and analytics allowed. Between the browser and the site lies a proxy that keeps every byte sent.
Each kind of private content (project name, document name, paragraph, cell, table, record, offline text, text of an interrupted
save) carries a random word. [`results.json`](results.json) holds the last run.

| Step | Seen |
|---|---|
| Create a project with Markdown, CSV and a sheet | Files on disk hold what was typed |
| Leave a cell and a record field open until Chrome has written its notes for "Restore pages" | Nothing private in the profile |
| Stop the server, open a new tab, edit text, sheet and CSV | Works; 0 requests arrive |
| Kill the browser during a save, start it without a connection | The old text is whole; the text of the last save is offered and comes back complete |
| Clear the site data | Every byte in the folder unchanged; the browser no longer knows the folder |
| Open the folder from a profile that never saw it | Everything there; opening changes only the note of what was open (`.workspace/last-opened.json`) |
| Back up, damage the copy, restore into an empty folder | The damaged file is refused; restored files are identical |
| Copy into a third folder | Compared equal, the original unchanged |
| Search requests, Chrome's network log and both profiles for the words | None found, as UTF-8 or UTF-16 |
| Let one word out on purpose | Found in all three, so the search works |

Local editing made no server call. Outside it the only requests other than `GET` were the two of consented analytics
(`/api/analytics/journey/…`), on page loads and before Local opened. Chrome itself asked five Google hosts for its own
purposes; the network here refused them, and nothing private was in what it tried to send.

## The leak

Chrome keeps the value of form fields for "Restore pages", in `Default/Sessions` of the profile, as
readable text. No storage a page can read shows it. The formula bar and the cell editor of the sheet had no
`autocomplete="off"`, so the active cell landed there; so could a name being changed in the Explorer or a field of a record.

**Rule for every later editor:** a field that takes a person's words carries `autocomplete="off"`.
`tests/browser/desk-privacy.spec.ts` opens every kind of field in the local Desk and fails for one without it.

## Browser tests that repeat it

They run headless with a folder in the browser's own storage, so no folder dialog and no permission question is real there.
The Desk specs also passed on the production build; the transfer, backup and setup specs need the dev server.

| Question | Spec in `tests/browser/` |
|---|---|
| Assistant context with open and unsaved local documents, analytics allowed, a thrown error, form fields | `desk-privacy` |
| Local text, conflicts, lost permission, sign-in in another tab, tab workspace | `desk-local`, `desk-local-tables` |
| Offline start, lost connection while saving, new release, cleared site data | `desk-offline` |
| Damaged backups, cancelled and repeated copies, consent before a service runs | `workspace-backup`, `project-transfer`, `workspace-controls` |
| Demo and account Desk unchanged | `desk-guest`, `desk-page-exit`, `desk-menu-parity`, `account-switch`, `supply-desk` |

The account is played by changed page data, the assistant by a refused request: what is checked is the request the page
makes, not an AI provider. `desk-mobile-bar` has one unreliable step on `/showcases/ui/dock` (arrow keys pressed at once after
the menu opens). It has nothing to do with workspaces and is still open.

## Folder and service compared

Median of 15 in Chrome 159, the folder real and on a local disk. The service is the stand-in in memory behind an
**invented** 50 ms per call, so its times say how many journeys an operation costs, not how fast a cloud would be.

| Operation | Folder | Calls to a server | Service, 50 ms per call | Its calls | Bytes sent |
|---|---:|---:|---:|---:|---:|
| Open the project | 14 ms | 0 | 51 ms | 1 | 97 |
| Open 20 kB | 14 ms | 0 | 51 ms | 1 | 160 |
| Open 1 MB | 18 ms | 0 | 53 ms | 1 | 160 |
| Save 20 kB | 81 ms | 0 | 51 ms | 1 | 20,681 |
| Save 1 MB | 154 ms | 0 | 76 ms | 1 | 1,025,181 |

A folder save takes longer than a plain write because it stores the save record, the earlier version and the document,
and reads the result back. The Desk saves at most every 10 s per document while a person types without a pause, so one hour
of that costs 0 calls in a folder and would cost up to 360 in a service.

## What loads when

JavaScript and CSS that a step asked for first, gzip, headless, counted by [`loading.ts`](loading.ts):

| Step | Files | kB |
|---|---:|---:|
| Open the Desk (Demo) | 203 | 554.2 |
| Choose "This device" | 22 | 68.3 |
| Connect a folder, make a project | 2 | 1.4 |
| Write Markdown | 0 | 0 |
| Show the preview | 2 | 0.6 |
| Make the first sheet | 9 | 30.2 |
| Make a record after it | 0 | 0 |
| Open the workspace controls | 10 | 32.8 |

So a visitor of the Demo pays nothing for local work, and the parts of local work come one by one.

## Not tried

- **Other systems:** Windows, macOS, any phone, Firefox, Safari. Only Chromium has a folder dialog at all
  ([support matrix](../folder-access/README.md#support-matrix)).
- **Hardware:** power loss, removable and network drives, folders that a cloud program synchronizes. A killed browser is not a power cut.
- **A real service, account, database or AI provider.** None exists for workspaces; every remote figure is an example.
- **Chrome's own sync, extensions and spelling services**, which a page cannot see or switch off.

## Run it

```bash
bun run build
node --experimental-strip-types scripts/workspace/scenario/probe.ts --write scripts/workspace/scenario/results.json
node --experimental-strip-types scripts/workspace/scenario/loading.ts
node --experimental-strip-types scripts/workspace/folder-saves/probe.ts --only service
```

A minute each at most. The first needs Xvfb, openbox and xdotool; `--shots <directory>` keeps pictures of the native windows.
