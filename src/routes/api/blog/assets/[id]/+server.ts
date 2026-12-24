import * as v from 'valibot';
import { getAssetFolder } from '#lib/server/blog/asset-folders.ts';
import { deleteAsset, getAssetById, updateAssetMetadata } from '#lib/server/blog/index.ts';
import { PatchAssetSchema } from '#lib/server/blog/schemas.ts';
import { isForeignKeyViolation } from '#lib/server/db/shared/folder-tree.ts';
import { describeFailure } from '#lib/server/errors/index.ts';
import { guardApiBlogAuthor, guardAssetOwnership } from '#lib/server/http/guards.ts';
import { createLimiter, rateLimitResponse } from '#lib/server/http/rate-limit.ts';
import { apiError, apiNoContent, apiOk, apiValidationError } from '#lib/server/http/response.ts';
import { deleteBlogObject } from '#lib/server/store/blog/index.ts';
import type { RequestHandler } from './$types';

const limiter = createLimiter('rl:blog:assets:mutate', 30, '1 m');

/** Update asset metadata (alt text, dimensions). */
export const PATCH: RequestHandler = async ({ params, request, locals }) => {
	const guard = guardApiBlogAuthor(locals);
	if ('error' in guard) return guard.error;
	const { user } = guard;

	const { success, reset } = await limiter.limit(user.id);
	if (!success) return rateLimitResponse(reset);

	const owned = guardAssetOwnership(await getAssetById(params.id), user);
	if ('error' in owned) return owned.error;

	const body = await request.json().catch(() => null);
	if (!body) return apiError(400, 'invalid_body', 'Request body must be valid JSON.');

	const parsed = v.safeParse(PatchAssetSchema, body);
	if (!parsed.success) return apiValidationError(parsed.issues);

	if (parsed.output.folderId) {
		const folder = await getAssetFolder(parsed.output.folderId, user.id);
		if (!folder) return apiError(404, 'folder_not_found', 'Target folder not found.');
	}

	const updated = await updateAssetMetadata(params.id, parsed.output, user.id);
	return apiOk({ asset: updated });
};

export const DELETE: RequestHandler = async ({ params, locals }) => {
	const guard = guardApiBlogAuthor(locals);
	if ('error' in guard) return guard.error;
	const { user } = guard;

	const { success: rlOk, reset } = await limiter.limit(user.id);
	if (!rlOk) return rateLimitResponse(reset);

	const owned = guardAssetOwnership(await getAssetById(params.id), user);
	if ('error' in owned) return owned.error;
	const { asset } = owned;

	// The row first: a post still showing the asset refuses this, and its image must survive the refusal.
	try {
		await deleteAsset(params.id);
	} catch (err) {
		if (!isForeignKeyViolation(err)) throw err;
		return apiError(409, 'asset_linked', 'Asset is still linked to posts. Unlink it first.');
	}

	// An object left behind has no row, so `blog-orphan-reaper` sweeps it.
	await deleteBlogObject(asset.storageKey).catch((err) => {
		console.error('[blog/assets] object left for the orphan reaper:', describeFailure(err));
	});

	return apiNoContent();
};
