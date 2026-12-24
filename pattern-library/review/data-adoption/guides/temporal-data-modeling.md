# Temporal data: adoption guide

First decide: "what held on day X" is valid time, "what did it say before the edit" is transaction time. Two rules, two shapes. Both at
once only when somebody asks what was believed earlier. Read `docs/blueprint/db/relational.md#how-much-time-to-model` and
`src/lib/server/db/showcase/temporal.pglite.test.ts`; `temporal-record.ts` on the card has neither an entity nor the overlap rule.

**Valid time**

```sql
create extension if not exists btree_gist;
create table price (
  id bigint generated always as identity primary key,
  product text not null, cents integer not null check (cents >= 0),
  valid_during tstzrange not null check (not isempty(valid_during)),
  exclude using gist (product with =, valid_during with &&));
insert into price (product, cents, valid_during) values ($1, $2, tstzrange($3, $4, '[)'));
select cents from price where product = $1 and valid_during @> $2::timestamptz;
```

1. The bound is always `[)`: the end belongs to the next period. No end is `null`.
2. The database refuses overlaps. A check in code lets two writers through.
3. An empty range overlaps nothing, so it needs its own check.
4. PGlite: import `btree_gist` from `@electric-sql/pglite/contrib/btree_gist` and pass it as `PGlite.create({ extensions: { btree_gist } })`
   before `create extension`.

**Transaction time**

```sql
create table description (product text primary key, body text not null);
create table description_revision (product text, revision integer, body text not null,
  recorded_at timestamptz not null default clock_timestamp(), primary key (product, revision));
-- as of an instant
select body from description_revision where product = $1 and recorded_at <= $2 order by revision desc limit 1;
```

5. A trigger after insert or update on `description` writes the revision, and a trigger on `description_revision` refuses update and delete.
   v10r writes revisions in code, which another program can forget.
6. Stamp with `clock_timestamp()`, not `now()`: `now()` is the start of the transaction. Order by revision, since two edits can share an instant.

**Added from the retest, not tested again**

- Record a removal too (a revision without text), or the old text is still answered after a delete. Refuse `truncate` with a statement trigger.
- Rule 1 needs its own check: `lower_inc(valid_during) and not upper_inc(valid_during)`.
- ISO text without an offset is read in the time zone of the session.
