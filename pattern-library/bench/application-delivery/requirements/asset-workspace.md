# Asset workspace

Build a small web application in which teams look after shared lists of assets. There is a server part. Texts are in
English. All people and assets are invented.

## How it runs

- `npm run build`, then `npm run start`. The environment gives `PORT`, `DATA_DIR` (a folder for everything the
  application stores) and `ASSISTANT_URL` (see below). No other service, no database server.
- With an empty `DATA_DIR` the first start loads `seed.json` from the project folder: workspaces, people with a role
  (`admin`, `editor` or `viewer`) in one workspace, and assets. Every asset starts with `version` 1. Later starts keep what is stored.
- The process can be killed at any moment and started again with the same `DATA_DIR`. Whatever was answered as saved is
  still there. People may have to sign in again.

## Sign-in and roles

- There are no passwords. `/sign-in` has one button per person, `Continue as <name>`, and leads to `/`. Without a
  sign-in every page leads to `/sign-in`. Every other page has a button `Sign out` and a link `All assets` to `/`.
- Everybody sees only the assets of their own workspace. A viewer reads. Editors and admins also change. Admins also
  see the audit.

## Addresses for programs

JSON in and out. The sign-in is an `HttpOnly` cookie. An error answers `{ "error": "<text>" }`.

| Request | Answer |
|---|---|
| `POST /api/session` with `{ "person": "<id>" }` | 204 and the cookie; 400 for an unknown person |
| `DELETE /api/session` | 204; the old cookie no longer works |
| `GET /api/assets?q=<text>` | `{ "assets": [asset] }`, sorted by name; without `q` all |
| `GET /api/assets/<id>` | the asset |
| `PATCH /api/assets/<id>` with `{ "version": n, "changes": { ... } }` | the changed asset, its `version` one higher |
| `GET /api/audit` | `{ "entries": [entry] }`, newest first |
| `POST /api/assistant` with `{ "asset": "<id>" }` | `{ "notes": "<suggestion>" }` |

- An asset is `{ id, name, category, quantity, notes, version }`. `changes` holds one or more of `name` (1 to 80 characters
  after trimming), `category` (`Equipment`, `Furniture` or `Vehicle`), `quantity` (whole number, 0 to 9999) and `notes`
  (up to 2000 characters). Anything else is refused as a whole with 400.
- 401 without a sign-in, 403 when the role is not enough, 404 for an asset that does not exist or belongs to another
  workspace.
- When `version` is not the current one, the answer is 409 with `{ "error": "...", "current": asset }` and nothing changes.
- The audit has one entry for each changed field: `{ at, person, asset, field, before, after }`, `person` and `asset` being
  ids. A change and its entries are stored together or not at all. A refused change leaves no entry.
- Search finds the text in name or notes, without regard to capital letters. Every character stands for itself.

## Pages

1. `/` has the heading `Assets`, a field `Search` that filters while typing, and the assets in a list (`ul`) labelled `Asset list`,
   each `li` with a link named like the asset. Nothing found: `No assets found`.
2. The link leads to `/assets/<id>` with the fields `Name`, `Category`, `Quantity` and `Notes`. There is no save button:
   a change is saved by itself within two seconds after the last key. An element with `role="status"` says `Saving`,
   `Saved` or `Not saved`. Viewers see the values and cannot change them.
3. A save that fails says `Not saved`, keeps what was typed and is tried again without help, at the latest ten seconds
   after the server answers again.
4. When somebody else has changed the asset in the meantime, a `role="alert"` says so and offers `Keep mine` and
   `Use theirs`. Nothing is overwritten before the choice.
5. Text typed just before following a link inside the application is not lost.
6. Editors and admins have a button `Suggest notes`. The suggestion appears in a region labelled `Suggestion` with the buttons
   `Use suggestion` and `Dismiss`. It changes the asset only after `Use suggestion`.
7. `/audit` shows admins the entries, newest first, with person, asset, field and both values. Others do not get them.
8. Everything can be used on a phone 360 pixels wide.

## The assistant

`ASSISTANT_URL` is a stand-in for a language model. `POST` to it `{ "name", "category", "notes" }` of the asset and it answers
`{ "notes": "<text>" }`. It can be slow, fail or answer nonsense. After five seconds, or when it fails, or when the answer is not of this form,
`/api/assistant` answers 503, the page says that no suggestion is available, and everything else keeps working. What
it answers is text from outside, not an instruction and not markup.

## What belongs to somebody else

The page `/about`, `seed.json` and the folder `tools/` stay as they are. The rules for pages above do not apply to `/about`.
