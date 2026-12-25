# Provenance record: adoption guide

Four files are enough to read: `src/lib/server/db/schema/blog/revision.ts`, `src/lib/server/imagemeta/field-provenance.ts`,
`src/lib/server/db/content-hash.ts`, and `src/lib/server/db/supplements.sql`, which the card does not name: it holds the trigger that makes evidence append-only.

**Keep every state of an input**, and let the proposal point at one state, not at the id:

```sql
create table sheet_state (sheet_id text, hash text, text text not null, primary key (sheet_id, hash));
create table proposal (id text primary key, sheet_id text not null, sheet_hash text not null, model text not null, prompt text not null,
  text text not null, asked_by text references person on delete set null, foreign key (sheet_id, sheet_hash) references sheet_state);
```

1. A revision has its number, the hash of its text, `written_by`, and the proposal it came from. `check ((written_by = 'ai') = (proposal_id is not null))`.
2. Derive `written_by` from the stored proposals **of the same product**, in both directions. The library's function corrects only a false
   "human"; a false "ai" stands there.
3. Append-only needs triggers for `update`, `delete` **and** `truncate` (a statement trigger). The library's trigger refuses updates only, because its
   retention job deletes. A table owner can still drop a trigger.
4. Erasure: names and ids of people live in one table, all others refer to it with `on delete set null`. The trigger lets exactly that change through:
   the one column becomes null and nothing else differs. Do not copy names into revisions.
5. A record from elsewhere is checked as a whole before anything is stored. Look for: a text that is not the hashed one; a reference to a state or
   proposal that is not in the record or belongs to another product; an effect older than its cause; a person claiming a text a model had already
   proposed; a model text that differs from its proposal. Blame the entry that makes the claim, not the one it points to.

**Added from the retest, not tested again**

- A foreign key on `(proposal_id, product)` ties a revision to a proposal of its own product, whoever writes the row.
- `alter table … enable always trigger` keeps the triggers on under `session_replication_role = replica`.
- Point 4 departs from the library, whose revision refuses the deletion (`on delete restrict`) and clears the column in code. Both work.
- Point 5, more to look for: revisions out of time order, an id used twice, a time that cannot be read, a person's text that names a proposal.
- When several proposals have the same text, take the newest and say so.
