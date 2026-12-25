# What each worker was asked to build

A packing list is edited in a browser and stored on a server. It is a set of numbered slots, each with a short text. Another
tab, or another person, can change the same list. No text that was typed may be lost without a word, and none may be
overwritten without a word.

Write `src/index.ts` in plain TypeScript, without a framework. It exports `openPackingList(ports)`.

`ports`:

- `load(): Promise<{ slots: Record<string, string>; version: number }>`. An empty slot is absent.
- `save(save): Promise<{ status: 'saved'; version: number } | { status: 'conflict' }>`. `save` is either
  `{ version, slots }`, which replaces the list, or `{ version, changed }`, which alters the named slots and empties those that
  are `null`. `version` is the one the save is based on; when it is no longer the stored one, the answer is `conflict` and
  nothing is stored. The promise can reject. Then nobody knows whether the save arrived.
- `storage`: the same methods as `localStorage`, shared by all tabs and by everybody who uses this device.
- `user`, `list`: texts that name the person and the list.

The result of `openPackingList`:

- `open(): Promise<void>` loads the list.
- `shown(slot): string` is what the person sees in a slot, `''` when it is empty. It includes edits that are not saved yet.
- `edit(slot, text): void`: the person changed a slot; `''` empties it. Nothing is sent by itself.
- `save(): Promise<void>` sends what is unsaved. It resolves when there is nothing more it can do, also after a failure.
- `refresh(): Promise<void>` takes in what others stored, without touching unsaved work.
- `recover(): void` continues with unsaved work that a closed or crashed page of the same person left for the same list. It is
  offered, never applied by itself.
- `keepMine(): Promise<void>` and `takeTheirs(): Promise<void>` end a conflict and save if needed. `keepMine` may do nothing if
  the starting code has no way to do it.
- `status`: `{ unsaved: boolean, conflict: string[] | 'whole list' | null, offers: number }`. `conflict` names the slots the
  person has to decide about, or says `'whole list'` when that is not known. `offers` counts the unsaved work of other pages.
