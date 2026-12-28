# The offline Desk

The Desk on this device keeps its documents in a folder, so it needs the site only for its code. "Make available offline" there has the worker store that code; from then on the Desk's address opens without a connection (`#lib/pwa/offline-desk-copy.ts`).

- **What is stored:** the prerendered `/offline` page once more, which draws `LocalDesk` without the rest of the site when it answers for the Desk's address, and the hashed files it can ever load, editors and backup dialog included. `scripts/build/offline-desk-files.ts` reads them from the client build and writes the list into the worker of the same build, so nobody keeps it by hand; the build stops when the list grows past `MAX_BYTES`. Fonts are not in it: without them the measured system faces show. Rule 2 of the [caching contract](../../../docs/blueprint/pwa.md) stands: no rendered page and no `__data.json` is ever stored.
- **Ready means complete.** The page is stored last, and the interface asks the cache, not a flag. A copy that fails is removed. A page that names a file of another release is refused, so two releases never mix.
- **Updates.** A new worker renews an existing copy while it installs, reusing files that did not change. If that fails, the release still installs and the earlier copy still opens. One earlier copy is kept, because a tab that held on to unsaved work through the update still loads its parts from there. The offline page itself never reloads for an update.
- **Cost.** Static files only, and only for browsers that asked: the whole list once, then what a release changed. Nothing runs on a server.
- **Limits.** Signing out and clearing site data remove the copy and the remembered folder, never the folder's files; the Desk then has to be opened online once. Safari may drop what a site stored after seven days of use without a visit to it. The account's Desk and the demo need a connection.

Checked by `tests/browser/desk-offline.spec.ts` (production build, real worker) and `src/lib/pwa/service-worker.test.ts`.
