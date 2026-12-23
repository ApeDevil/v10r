/**
 * FOLDER-TREE PRIMITIVES — shared across all nestable content domains.
 *
 * Every folder-bearing domain (desk, blog posts, blog assets) needs:
 * - the same typed errors so one client error matrix covers all three surfaces
 * - the same cycle-check CTE, parameterized by table
 * - the same PG unique-violation detection for name conflicts
 * - the same per-owner lock, because every check here is a read that a later write
 *   depends on (see `lockFolderTree`)
 *
 * The cycle check walks `parent_id` upward from a candidate new parent, scoped
 * by `user_id`, and returns whether the folder being moved appears in its own
 * ancestor chain. Mirrors the server-side recursion, not the client `isCycleMove`.
 */
import { type SQL, sql } from 'drizzle-orm';
import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core';
import { rowsOf } from '#lib/server/db/rows.ts';

export class FolderNotFoundError extends Error {
	readonly code = 'folder_not_found' as const;
	constructor(public folderId: string) {
		super(`Folder ${folderId} not found.`);
		this.name = 'FolderNotFoundError';
	}
}

export class FolderNameConflictError extends Error {
	readonly code = 'folder_name_conflict' as const;
	constructor(
		public parentId: string | null,
		public name: string,
		public suggestedName: string,
	) {
		super(`A folder named "${name}" already exists in the target parent.`);
		this.name = 'FolderNameConflictError';
	}
}

export class FolderCycleError extends Error {
	readonly code = 'folder_cycle' as const;
	constructor(
		public folderId: string,
		public targetParentId: string,
	) {
		super('Cannot move a folder into itself or one of its descendants.');
		this.name = 'FolderCycleError';
	}
}

export class FolderNotEmptyError extends Error {
	readonly code = 'folder_not_empty' as const;
	constructor(
		public folderId: string,
		public childCount: number,
	) {
		super(`Folder contains ${childCount} item(s).`);
		this.name = 'FolderNotEmptyError';
	}
}

/** Postgres unique-violation SQLSTATE. */
export const PG_UNIQUE_VIOLATION = '23505';
const PG_FOREIGN_KEY_VIOLATION = '23503';

/**
 * Drizzle wraps driver errors in `DrizzleQueryError`, exposing the original via
 * `.cause`. Walk the cause chain up to a reasonable depth to handle nested wrappers.
 */
export function isUniqueViolation(e: unknown): boolean {
	return hasPgCode(e, PG_UNIQUE_VIOLATION);
}

export function isForeignKeyViolation(e: unknown): boolean {
	return hasPgCode(e, PG_FOREIGN_KEY_VIOLATION);
}

function hasPgCode(e: unknown, expected: string): boolean {
	let current: unknown = e;
	for (let depth = 0; depth < 5 && current; depth++) {
		if (typeof current === 'object' && current !== null) {
			const code = (current as { code?: unknown }).code;
			if (code === expected) return true;
			current = (current as { cause?: unknown }).cause;
		} else {
			break;
		}
	}
	return false;
}

/** "Foo" → "Foo (2)", "Foo (2)" → "Foo (3)". Used in name-conflict error payloads. */
export function suggestNextName(name: string): string {
	const m = name.match(/^(.*) \((\d+)\)$/);
	if (m) return `${m[1]} (${Number.parseInt(m[2], 10) + 1})`;
	return `${name} (2)`;
}

/**
 * Serialize structural changes to one user's folder tree.
 *
 * Every guard here is a read that a later write depends on, and nothing stops a
 * concurrent request invalidating the answer in between. Two moves that each pass
 * their own check — A under B, and B under A — commit a cycle belonging to no root.
 * The damage is not cosmetic: the subtree leaves the Explorer, which renders downward
 * from the root, and `collectSubtreeIds` never returns against it, because `UNION ALL`
 * has nothing to stop the walk going round. A recursive delete anywhere in that cycle
 * then holds its connection open until something else kills it.
 *
 * A transaction-scoped advisory lock closes the window, and it has to be taken before
 * the first read rather than between the check and the write — the whole check-and-act
 * is the critical section. The key is the qualified table plus the owner, so one user's
 * tree never waits on another's, and the two folder domains never wait on each other.
 * A `hashtext` collision costs an unnecessary wait, never a wrong answer.
 *
 * Released by commit or rollback. There is no unlock call, deliberately: an early
 * `return` inside the transaction must not be able to leave the tree unguarded.
 */
export async function lockFolderTree(
	tx: { execute: (q: SQL) => Promise<unknown> },
	table: PgTable,
	userId: string,
): Promise<void> {
	const { schema, name } = getTableConfig(table);
	const tree = `${schema ?? 'public'}.${name}`;
	await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${tree}), hashtext(${userId}))`);
}

/**
 * Run the ancestor-walk cycle check against an arbitrary folder table.
 *
 * Returns `true` when moving `folderId` under `targetParentId` would create a
 * cycle — i.e. the target is the folder itself or any of its descendants.
 *
 * Why a helper: desk, blog-post, and blog-asset folders each live in their own
 * table with narrow FKs; without this, each domain would hand-maintain its own
 * recursive CTE and they would drift.
 */
export async function isCycleMove(
	dbExec: { execute: (q: SQL) => Promise<unknown> },
	table: PgTable,
	folderId: string,
	targetParentId: string,
	userId: string,
): Promise<boolean> {
	if (folderId === targetParentId) return true;
	// The recursive term carries `user_id` too, not just the seed. Scoping only
	// the seed lets the walk climb THROUGH another user's rows once a foreign
	// parent_id exists in the tree, which is exactly the state a missing
	// destination-ownership check produces (see assertOwnedDestination).
	const result = await dbExec.execute(sql`
		WITH RECURSIVE ancestors AS (
			SELECT id, parent_id FROM ${table} WHERE id = ${targetParentId} AND user_id = ${userId}
			UNION ALL
			SELECT f.id, f.parent_id FROM ${table} f
			JOIN ancestors a ON f.id = a.parent_id
			WHERE f.user_id = ${userId}
		)
		SELECT EXISTS(SELECT 1 FROM ancestors WHERE id = ${folderId}) AS is_cycle
	`);
	return rowsOf<{ is_cycle: boolean }>(result)[0]?.is_cycle === true;
}

/**
 * Collect every descendant id in the subtree rooted at `folderId`, including
 * the root itself. Used by recursive delete for audit-log / Neo4j sync.
 */
export async function collectSubtreeIds(
	dbExec: { execute: (q: SQL) => Promise<unknown> },
	table: PgTable,
	folderId: string,
	userId: string,
): Promise<string[]> {
	// `user_id` is repeated in the recursive term deliberately. Scoping only the
	// seed would let the walk cross tenants: a foreign folder parented under one of
	// this user's own would be collected here and then fed to the audit log and
	// the Neo4j sync, so one user's delete would emit operations against rows they
	// never owned.
	const result = await dbExec.execute(sql`
		WITH RECURSIVE subtree AS (
			SELECT id FROM ${table} WHERE id = ${folderId} AND user_id = ${userId}
			UNION ALL
			SELECT f.id FROM ${table} f
			JOIN subtree s ON f.parent_id = s.id
			WHERE f.user_id = ${userId}
		)
		SELECT id FROM subtree
	`);
	return rowsOf<{ id: string }>(result).map((r) => r.id);
}

/**
 * Reject a destination folder that is not the caller's.
 *
 * The row being written was already ownership-checked; the DESTINATION was not.
 * Without this, `parentId`/`folderId` can name another user's folder, which
 * silently produces a cross-tenant tree: invisible in the owner's UI, and —
 * because `parent_id` is `ON DELETE CASCADE` — reachable by that owner's next
 * delete. Postgres cascades have no user scoping, so this check is the only
 * thing preventing it.
 *
 * Lives at the mutation layer on purpose. The blog ROUTES happen to pre-check
 * their destination and the desk routes do not, so putting it here is what
 * makes every future caller — AI tools included — inherit the guarantee.
 *
 * `null` means "root", which is always a legal destination.
 */
export async function assertOwnedDestination(
	dbExec: { execute: (q: SQL) => Promise<unknown> },
	table: PgTable,
	destId: string | null | undefined,
	userId: string,
): Promise<void> {
	if (destId === null || destId === undefined) return;
	const result = await dbExec.execute(sql`
		SELECT 1 AS ok FROM ${table} WHERE id = ${destId} AND user_id = ${userId} LIMIT 1
	`);
	const found = rowsOf(result).length;
	// Same error as a genuinely missing folder: "not yours" and "doesn't exist"
	// must be indistinguishable, or the failure becomes an existence oracle for
	// other users' folder ids.
	if (!found) throw new FolderNotFoundError(destId);
}
