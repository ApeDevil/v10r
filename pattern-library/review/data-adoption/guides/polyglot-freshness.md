# Two stores without a shared transaction: adoption guide

Postgres decides, the other store is a copy. Read the header of `src/lib/server/retrieval/retirement.ts`; its statements are in
`src/lib/server/db/retrieval/mutations.ts`, which the card does not name. The outbox and reconcile snippets in the doc are weaker than the
code: they close a debt without looking and give up after three tries.

**The debt lives in the row**, written by the same statement as the change:

```sql
create table note (id text primary key, owner_id text not null, body text not null, removed_at timestamptz,
  mirror_owed boolean not null default true, mirror_generation integer not null default 1);
-- remove
update note set removed_at = now(), mirror_owed = true, mirror_generation = mirror_generation + 1
  where id = $1 and owner_id = $2 and removed_at is null returning id;
-- close, only for the generation seen before the work began
update note set mirror_owed = false where id = $1 and mirror_generation = $2 returning id;
```

1. Write or remove in the mirror, then **read back**. Close only when the read-back shows the wanted state: gone, or the same content.
2. If closing hits no row, the note changed meanwhile: raise the generation and leave the debt open. That undoes a copy that lands late.
3. A failing mirror is no error for the caller. The debt stays, for ever if need be; never give up after n tries.
4. The debt covers both directions: a new copy is owed just like a removal.
5. Reads take only ids from the mirror. Text, owner and "not removed" come from Postgres. So a removed note is invisible at once.
6. Reconcile reads the mirror's inventory first and Postgres second, checks that it is a list of proper ids, and changes nothing otherwise.
   For each id missing from the list ask `find` as well: if the mirror has it, the list is not to be trusted.
   Leave out notes with an open debt: they are not "unrecorded". A listed id Postgres does not know, or knows as removed, is an orphan.
7. Retired rows stay in Postgres until the debt is closed.

**Added from the retest, not tested again**

- Point 2 catches a late copy only while its writer still runs. If the mirror answers before it is finished, a copy can land after the
  removal was closed: look again at recently removed notes, or leave it to reconcile. Search never shows it.
- Point 6 gives a false alarm for a note added or settled between the two reads: leave those out.
- Give each call to the mirror a time limit, and decide what a listed id means that `find` does not know.
- Compare text and owner of a copy as well, not only its id.
