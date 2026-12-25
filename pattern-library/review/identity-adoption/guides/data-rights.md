# See it, delete it, let it expire: adoption guide

For `gdpr-data-rights` and `data-retention`. No package is needed beyond your database. The cards link folders; these are the files.

**Core files**

| File | Take |
|---|---|
| `src/lib/server/privacy/mutations.ts` | The order of an erasure |
| `src/lib/server/privacy/report.ts`, `settle` | A part that cannot be read is named as missing; the rest is still given |
| `src/lib/server/retention/schedule.ts` | One list of periods that the job works from |
| `src/lib/server/retention/coverage.ts` | Tables that end another way, each with its reason |

**Erase, in this order**

1. List the copies outside the database. Delete each file, and its row only after its own file. When it fails, stop: the rows that are left show what is still to do.
2. Open a transaction, lock the account's row, and look for files **again**. A file added meanwhile means: leave the transaction and go back to 1, or answer "incomplete". A foreign key to the account makes an upload wait for that lock.
3. In the same transaction unlink what the law tells you to keep, and delete by name what has no `on delete cascade`.
4. The account last. As long as it exists the person can ask again. An unknown person is a finished erasure.

Give every call outside a time limit; v10r handles only calls that fail, not ones that never answer.

**Must hold**

5. The report names its columns; never `select *`, or the next secret column goes out with it.
6. Hide part of an address by reading it as an address. v10r cuts text: `::ffff:203.0.113.7` loses the part it wants to show, and a word that is no address comes out unhidden. Hide what you cannot read completely.
7. Periods stand in one exported list, and the job loops over it. "Older than" leaves the row that is exactly that old.
8. Ask the **live database** what is not covered (`pg_class`, `pg_constraint`). v10r asks its schema files in a test and does not see a table made by hand. Two questions per table: how do its rows end, and if it belongs to a person, does the report give it?
9. `on delete cascade` ends rows only when the parent's rows end. A cascade to the table itself settles nothing. The safe default for an unknown table is "open", whatever its columns are called.

Added after the retry: a cascade over a column that may be null leaves the rows without a parent forever. A time limit around a transaction does not stop it: it can still commit after "incomplete" was answered, so check a flag before the last step.

Only for v10r: Redis and graph copies, consent, the page for visitors, the job runner.
