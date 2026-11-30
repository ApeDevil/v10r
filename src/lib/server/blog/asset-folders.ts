/**
 * BLOG ASSET-FOLDER mutations + queries — mirror of post-folders.ts scoped to
 * the `blog.asset_folder` table. Uses the shared cycle-check helpers and typed
 * errors for cross-domain consistency.
 *
 * Uploader vs user: `blog.asset.uploader_id` is nullable (assets survive user
 * deletion). But folder ownership is per-user, auth-scoped via the same
 * `guardApiBlogAuthor` as the rest of the blog surface — a folder with a null
 * user would have nowhere to live, so the column stays NOT NULL and cascades
 * on user deletion. Orphaned assets (after uploader delete) lose their
 * `folder_id` via the asset.folder_id `SET NULL` FK.
 */
import { and, count, eq, inArray, sql } from 'drizzle-orm';
import { createId } from '#lib/server/db/id.ts';
import { db } from '#lib/server/db/index.ts';
import { asset, assetFolder } from '#lib/server/db/schema/blog/index.ts';
import {
	assertOwnedDestination,
	collectSubtreeIds,
	FolderCycleError,
	FolderNameConflictError,
	FolderNotEmptyError,
	FolderNotFoundError,
	isCycleMove,
	isUniqueViolation,
	lockFolderTree,
	suggestNextName,
} from '#lib/server/db/shared/folder-tree.ts';

export const ASSET_FOLDER_LIST_CAP = 500;

/** Get a single asset folder scoped by user. Returns null when not found. */
export async function getAssetFolder(id: string, userId: string) {
	const [row] = await db
		.select()
		.from(assetFolder)
		.where(and(eq(assetFolder.id, id), eq(assetFolder.userId, userId)))
		.limit(1);
	return row ?? null;
}

export async function listAssetFolders(userId: string) {
	const items = await db
		.select({
			id: assetFolder.id,
			parentId: assetFolder.parentId,
			name: assetFolder.name,
			createdAt: assetFolder.createdAt,
			updatedAt: assetFolder.updatedAt,
		})
		.from(assetFolder)
		.where(eq(assetFolder.userId, userId))
		.orderBy(sql`${assetFolder.parentId} NULLS FIRST`, assetFolder.name)
		.limit(ASSET_FOLDER_LIST_CAP + 1);
	return {
		items: items.slice(0, ASSET_FOLDER_LIST_CAP),
		overflow: items.length > ASSET_FOLDER_LIST_CAP,
	};
}

export async function createAssetFolder(userId: string, name = 'New Folder', parentId: string | null = null) {
	await assertOwnedDestination(db, assetFolder, parentId, userId);
	try {
		const [row] = await db
			.insert(assetFolder)
			.values({ id: createId.assetFolder(), userId, parentId, name })
			.returning();
		return row;
	} catch (e) {
		if (isUniqueViolation(e)) throw new FolderNameConflictError(parentId, name, suggestNextName(name));
		throw e;
	}
}

export async function renameAssetFolder(id: string, userId: string, name: string) {
	try {
		const [row] = await db
			.update(assetFolder)
			.set({ name, updatedAt: new Date() })
			.where(and(eq(assetFolder.id, id), eq(assetFolder.userId, userId)))
			.returning();
		if (!row) throw new FolderNotFoundError(id);
		return row;
	} catch (e) {
		if (isUniqueViolation(e)) {
			const [row] = await db
				.select({ parentId: assetFolder.parentId })
				.from(assetFolder)
				.where(and(eq(assetFolder.id, id), eq(assetFolder.userId, userId)))
				.limit(1);
			throw new FolderNameConflictError(row?.parentId ?? null, name, suggestNextName(name));
		}
		throw e;
	}
}

export async function moveAssetFolder(id: string, userId: string, parentId: string | null) {
	return db.transaction(async (tx) => {
		// Before the first read, not between the check and the write: the cycle check
		// answers a question a concurrent move can invalidate. See lockFolderTree.
		await lockFolderTree(tx, assetFolder, userId);

		const [target] = await tx
			.select()
			.from(assetFolder)
			.where(and(eq(assetFolder.id, id), eq(assetFolder.userId, userId)))
			.limit(1);
		if (!target) throw new FolderNotFoundError(id);

		// Destination ownership — isCycleMove's user-scoped seed silently reports
		// "no cycle" for a foreign parent rather than rejecting it.
		await assertOwnedDestination(tx, assetFolder, parentId, userId);

		if (parentId && (await isCycleMove(tx, assetFolder, id, parentId, userId))) {
			throw new FolderCycleError(id, parentId);
		}

		try {
			const [row] = await tx
				.update(assetFolder)
				.set({ parentId, updatedAt: new Date() })
				.where(and(eq(assetFolder.id, id), eq(assetFolder.userId, userId)))
				.returning();
			if (!row) throw new FolderNotFoundError(id);
			return row;
		} catch (e) {
			if (isUniqueViolation(e)) throw new FolderNameConflictError(parentId, target.name, suggestNextName(target.name));
			throw e;
		}
	});
}

export async function deleteAssetFolder(
	id: string,
	userId: string,
	options: { recursive?: boolean } = {},
): Promise<{ id: string; name: string; deletedIds: string[] }> {
	const { recursive = false } = options;

	return db.transaction(async (tx) => {
		// Both branches read the tree and then act on what they read: "is it empty"
		// and "which ids am I about to cascade away" are stale the moment a
		// concurrent move lands. See lockFolderTree.
		await lockFolderTree(tx, assetFolder, userId);

		const [target] = await tx
			.select()
			.from(assetFolder)
			.where(and(eq(assetFolder.id, id), eq(assetFolder.userId, userId)))
			.limit(1);
		if (!target) throw new FolderNotFoundError(id);

		if (!recursive) {
			const [sub] = await tx
				.select({ n: count() })
				.from(assetFolder)
				.where(and(eq(assetFolder.parentId, id), eq(assetFolder.userId, userId)));
			const [assets] = await tx
				.select({ n: count() })
				.from(asset)
				.where(and(eq(asset.folderId, id), eq(asset.uploaderId, userId)));
			const total = (sub?.n ?? 0) + (assets?.n ?? 0);
			if (total > 0) throw new FolderNotEmptyError(id, total);

			// What is left (nothing live) moves to root: the placement FK is NO ACTION.
			await tx.update(asset).set({ folderId: null }).where(eq(asset.folderId, id));
			const [row] = await tx
				.delete(assetFolder)
				.where(and(eq(assetFolder.id, id), eq(assetFolder.userId, userId)))
				.returning();
			if (!row) throw new FolderNotFoundError(id);
			return { id: row.id, name: row.name, deletedIds: [row.id] };
		}

		const deletedIds = await collectSubtreeIds(tx, assetFolder, id, userId);

		// The subtree's assets move to root before the subtree goes: the placement FK is
		// NO ACTION, and the composite FK keeps every placement inside its owner's tree.
		if (deletedIds.length > 0)
			await tx.update(asset).set({ folderId: null }).where(inArray(asset.folderId, deletedIds));
		const [row] = await tx
			.delete(assetFolder)
			.where(and(eq(assetFolder.id, id), eq(assetFolder.userId, userId)))
			.returning();
		if (!row) throw new FolderNotFoundError(id);
		return { id: row.id, name: row.name, deletedIds };
	});
}
