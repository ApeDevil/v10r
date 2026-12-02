import { error, fail } from '@sveltejs/kit';
import { BLOG_PAGE_SIZE } from '#lib/server/admin/config.ts';
import { getAuditContext, recordAuditEvent } from '#lib/server/admin/index.ts';
import {
	getLatestRevision,
	listPosts,
	publishRevision,
	softDeletePost,
	unpublishPost,
	updatePostMetadata,
} from '#lib/server/blog/index.ts';
import { commandFields } from '#lib/server/http/command-form.ts';
import { requireAdmin } from '#lib/server/http/guards.ts';
import { readUrlState } from '#lib/state/url-state.ts';
import type { Actions, PageServerLoad } from './$types';
import { postsListParams } from './list-params';

export const load: PageServerLoad = async ({ url, locals }) => {
	requireAdmin(locals);

	const { q, page, sort, dir, status: statusFilter } = readUrlState(url.searchParams, postsListParams);
	const status = statusFilter === 'all' ? undefined : statusFilter;

	const { items, total } = await listPosts({
		status,
		search: q || undefined,
		page,
		pageSize: BLOG_PAGE_SIZE,
		sort,
		dir,
	});

	return {
		title: 'Posts',
		posts: items.map((p) => ({
			...p,
			createdAt: p.createdAt.toISOString(),
			updatedAt: p.updatedAt.toISOString(),
			publishedAt: p.publishedAt?.toISOString() ?? null,
		})),
		page,
		totalPages: Math.max(1, Math.ceil(total / BLOG_PAGE_SIZE)),
		q,
		sort,
		dir,
		statusFilter,
	};
};

function getPostId(formData: FormData): string {
	const command = commandFields(formData, ['postId']);
	if (!command.ok) error(400, 'Post ID required');
	return command.fields.postId;
}

export const actions: Actions = {
	publish: async (event) => {
		requireAdmin(event.locals);
		const formData = await event.request.formData();
		const postId = getPostId(formData);

		try {
			const rev = await getLatestRevision(postId, 'en');
			if (!rev) return fail(400, { message: 'Post has no revisions to publish.' });

			await publishRevision(postId, 'en', rev.id);

			const ctx = getAuditContext(event.locals.user, event.getClientAddress());
			await recordAuditEvent({
				...ctx,
				action: 'blog.post.publish',
				targetType: 'post',
				targetId: postId,
				detail: { revisionId: rev.id },
			});

			return { success: true, message: 'Post published.' };
		} catch (e) {
			if (e && typeof e === 'object' && 'status' in e) throw e;
			return fail(500, { message: e instanceof Error ? e.message : 'Failed to publish.' });
		}
	},

	unpublish: async (event) => {
		requireAdmin(event.locals);
		const formData = await event.request.formData();
		const postId = getPostId(formData);

		try {
			await unpublishPost(postId);

			const ctx = getAuditContext(event.locals.user, event.getClientAddress());
			await recordAuditEvent({
				...ctx,
				action: 'blog.post.unpublish',
				targetType: 'post',
				targetId: postId,
			});

			return { success: true, message: 'Post unpublished.' };
		} catch (e) {
			if (e && typeof e === 'object' && 'status' in e) throw e;
			return fail(500, { message: e instanceof Error ? e.message : 'Failed to unpublish.' });
		}
	},

	archive: async (event) => {
		requireAdmin(event.locals);
		const formData = await event.request.formData();
		const postId = getPostId(formData);

		try {
			// null owner: admin-gated action, and no folderId is written here.
			await updatePostMetadata(postId, { status: 'archived' }, null);

			const ctx = getAuditContext(event.locals.user, event.getClientAddress());
			await recordAuditEvent({
				...ctx,
				action: 'blog.post.archive',
				targetType: 'post',
				targetId: postId,
			});

			return { success: true, message: 'Post archived.' };
		} catch (e) {
			if (e && typeof e === 'object' && 'status' in e) throw e;
			return fail(500, { message: e instanceof Error ? e.message : 'Failed to archive.' });
		}
	},

	delete: async (event) => {
		requireAdmin(event.locals);
		const formData = await event.request.formData();
		const postId = getPostId(formData);

		try {
			await softDeletePost(postId);

			const ctx = getAuditContext(event.locals.user, event.getClientAddress());
			await recordAuditEvent({
				...ctx,
				action: 'blog.post.delete',
				targetType: 'post',
				targetId: postId,
			});

			return { success: true, message: 'Post deleted.' };
		} catch (e) {
			if (e && typeof e === 'object' && 'status' in e) throw e;
			return fail(500, { message: e instanceof Error ? e.message : 'Failed to delete.' });
		}
	},
};
