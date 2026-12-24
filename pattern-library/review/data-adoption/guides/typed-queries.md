# Typed queries: adoption guide

Records `schema-type-inference` and `queries-mutations-split`. Packages: `drizzle-orm` and a driver.

**Shape**: one folder per domain with `schema.ts` (tables), `queries.ts` (reads, never a write) and `mutations.ts` (writes).
Functions take the database as first argument, so they also run inside a caller's transaction.
In v10r read `src/lib/server/db/desk/` as the example, not all of `src/lib/server/db`.

```ts
export const workSchema = pgSchema('work');                         // one per domain; export it and every enum
export const taskState = workSchema.enum('task_state', ['open', 'doing', 'done']);
export type TaskState = (typeof task.$inferSelect)['state'];        // types come from the tables, never by hand
export type Task = Awaited<ReturnType<typeof listTasks>>['items'][number];
```

**Must hold**

1. Name each column in `select`, `returning` and `values`. A spread into `values()` or a name inside a raw SQL text lets a renamed column through the type check.
2. The owner check is part of the statement, also for updates (`inArray(task.projectId, ownedProjects)`). No row back means "not found".
3. States are a Postgres enum, parents a foreign key, an email unique on `lower(email)`. The types alone stop nobody.
4. Lists page by the last row: `(created_at, id) < (cursor)`, newest first, `limit + 1` rows. Offsets skip and repeat.
   Read the timestamp with `mode: 'string'`: a JavaScript `Date` drops microseconds and the cursor then skips rows.
5. `count(*)` comes back as text: cast to `int`. Group from the parent with a left join, or empty parents vanish.
6. Drizzle wraps the driver's error: the SQLSTATE is `error.cause.code`, not `error.code`.
7. The index must repeat the order of the list. `.desc()` in an index means nulls last, `desc()` in a query means nulls first.

**Tables without a migration tool** (tests, an embedded database): run the SQL yourself. Nothing compares it with the Drizzle schema, so
test every column once, or generate it with `drizzle-kit/api`.

**Ignore** in the docs: `db.query` examples (v10r does not use them) and `mapDbError` in `relational.md` (reads the wrong error).

**Added from the retest, not tested again**

- `generateMigration(generateDrizzleJson({}), generateDrizzleJson(tables))` from `drizzle-kit/api` returns the statements. Both workers used it;
  `drizzle-kit` is then a normal dependency.
- Rule 7, when the owner sits on the parent table: an index led by `project_id` does not serve the order across several projects. One worker's
  plan over 20,000 tasks used an index on `(created_at, id)` plus one on `project_id`.
- `desk/` breaks these rules in places: optional database as last argument, bare `select()` and `returning()`, offset paging.
- Check the cursor and the limit that come back from a caller.
