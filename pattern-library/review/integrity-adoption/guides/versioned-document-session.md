# Versioned document session: adoption guide

`src/lib/state/document-autosave.ts` and `document-drafts.ts` are the whole browser half and need no framework (one import: `canonical-json.ts`,
only for content that is not plain text). The spreadsheet file is wiring. The server half is one statement:

```sql
update note set text = $2, version = version + 1 where id = $1 and version = $3 returning version   -- no row: conflict
```

1. Keep four things: the confirmed text and version, the unsent text (`null` when none; `''` is an edit), whether there is a conflict, and the saves without an answer.
2. One save at a time. After a success, clear the unsent text only if it is still what was sent; otherwise go on with the next save.
3. A failed save may have landed. Remember **every** text sent without an answer until one is confirmed. On a conflict, load: if the stored text
   is one of them, it is your own; continue from its version. The library remembers only the first and the last and reports a false conflict for one in between.
4. In conflict nothing is sent. The library has no "mine or theirs": build it. `conflict()` loads the stored text and keeps the version it showed;
   `resolve('mine')` saves on **that** version, so a third text is a new conflict. A draft from an old version is a conflict at once.
5. Write the unsent text to storage at each edit, before any network: key `<kind>:<user>:<document>:<random writer>`, each part URI-encoded,
   with its base version. Remove it only after a confirmed save or a choice of the user. Offer the slots of others, skip broken ones, apply none by yourself.
6. When a draft is adopted, write your own slot first, then remove the old one.
7. `reload()` loads first and replaces after. If the load fails, set the save timer again: the library forgets to.
8. If the first load failed, no edit is accepted; the empty editor must never be saved.

**Added from the retest, not tested again**

- The texts sent without an answer belong in the draft slot too. Otherwise a save that landed just before a crash looks like a conflict on the next visit.
- "Mine" needs a text that was shown: refuse it before `conflict()` was called. Adopting a draft over own unsaved work must refuse as well.
- `reload()` waits for a save in flight and gives way to an edit typed meanwhile.
