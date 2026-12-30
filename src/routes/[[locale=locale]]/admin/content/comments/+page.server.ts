import { fail } from '@sveltejs/kit';
import { hideComment, listForModeration, removeComment, unhideComment } from '#lib/server/blog/comments/index.ts';
import { commandFields, readCommandFields } from '#lib/server/http/command-form.ts';
import { requireAdmin } from '#lib/server/http/guards.ts';
import { readPage } from '#lib/server/http/pagination.ts';
import { withShownAddress } from '#lib/server/shown-address.ts';
import type { CommentStatus } from '#lib/types/db-enums.ts';
import type { Actions, PageServerLoad } from './$types';

const STATUSES = new Set(['visible', 'hidden', 'removed', 'all']);

export const load: PageServerLoad = async ({ url, locals }) => {
	requireAdmin(locals);
	const statusParam = url.searchParams.get('status') ?? 'all';
	const status = (STATUSES.has(statusParam) ? statusParam : 'all') as CommentStatus | 'all';
	const postId = url.searchParams.get('postId') ?? undefined;
	const q = url.searchParams.get('q') ?? undefined;
	const page = readPage(url);

	const result = await listForModeration({ status, postId, q, page, pageSize: 25 });
	return {
		...result,
		items: withShownAddress(result.items, 'authorEmail'),
		filters: { status, postId: postId ?? '', q: q ?? '' },
	};
};

export const actions: Actions = {
	hide: async ({ request, locals }) => {
		const { user } = requireAdmin(locals);
		const fd = await request.formData();
		const command = commandFields(fd, ['id']);
		if (!command.ok) return fail(400, { error: 'id required' });
		const { id } = command.fields;
		const reasonValue = fd.get('reason');
		const reason = typeof reasonValue === 'string' && reasonValue ? reasonValue : undefined;
		await hideComment({ commentId: id, actor: { id: user.id, email: user.email }, reason, ipAddress: locals.clientIp });
		return { hidden: true };
	},
	unhide: async ({ request, locals }) => {
		const { user } = requireAdmin(locals);
		const command = await readCommandFields(request, ['id']);
		if (!command.ok) return fail(400, { error: 'id required' });
		const { id } = command.fields;
		await unhideComment({ commentId: id, actor: { id: user.id, email: user.email }, ipAddress: locals.clientIp });
		return { restored: true };
	},
	remove: async ({ request, locals }) => {
		const { user } = requireAdmin(locals);
		const fd = await request.formData();
		const command = commandFields(fd, ['id']);
		if (!command.ok) return fail(400, { error: 'id required' });
		const { id } = command.fields;
		const reasonValue = fd.get('reason');
		const reason = typeof reasonValue === 'string' && reasonValue ? reasonValue : undefined;
		await removeComment({
			commentId: id,
			actor: { id: user.id, email: user.email },
			reason,
			ipAddress: locals.clientIp,
		});
		return { removed: true };
	},
};
