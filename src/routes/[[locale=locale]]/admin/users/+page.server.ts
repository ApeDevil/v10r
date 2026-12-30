import { fail } from '@sveltejs/kit';
import { and, asc, count, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { USERS_PAGE_SIZE } from '#lib/server/admin/config.ts';
import { getAuditContext, recordAuditEvent } from '#lib/server/admin/index.ts';
import { clearRevocation, stampRevocation } from '#lib/server/auth/revocation.ts';
import { db } from '#lib/server/db/index.ts';
import { session as sessionTable, user } from '#lib/server/db/schema/auth/index.ts';
import { describeFailure } from '#lib/server/errors/index.ts';
import { commandFields, readCommandFields } from '#lib/server/http/command-form.ts';
import { requireAdmin } from '#lib/server/http/guards.ts';
import { withShownAddress } from '#lib/server/shown-address.ts';
import { readUrlState } from '#lib/state/url-state.ts';
import type { Actions, PageServerLoad } from './$types';
import { usersListParams } from './list-params';

export const load: PageServerLoad = async ({ url, locals }) => {
	requireAdmin(locals);

	const { q, page, sort, dir, status: statusFilter } = readUrlState(url.searchParams, usersListParams);
	const offset = (page - 1) * USERS_PAGE_SIZE;

	const conditions = [];

	if (q) {
		conditions.push(or(ilike(user.email, `%${q}%`), ilike(user.name, `%${q}%`)));
	}

	if (statusFilter === 'active') {
		conditions.push(or(eq(user.banned, false), sql`${user.banned} IS NULL`));
	} else if (statusFilter === 'banned') {
		conditions.push(eq(user.banned, true));
	}

	const where = conditions.length > 0 ? and(...conditions) : undefined;
	const orderBy = dir === 'asc' ? asc(user[sort]) : desc(user[sort]);

	const [users, totalResult] = await Promise.all([
		db
			.select({
				id: user.id,
				name: user.name,
				email: user.email,
				emailVerified: user.emailVerified,
				image: user.image,
				banned: user.banned,
				banReason: user.banReason,
				createdAt: user.createdAt,
			})
			.from(user)
			.where(where)
			.orderBy(orderBy)
			.limit(USERS_PAGE_SIZE)
			.offset(offset),
		db.select({ total: count() }).from(user).where(where),
	]);

	const total = totalResult[0]?.total ?? 0;

	return {
		title: 'Users',
		users: withShownAddress(users, 'email').map((u) => ({
			...u,
			createdAt: u.createdAt.toISOString(),
		})),
		page,
		totalPages: Math.max(1, Math.ceil(total / USERS_PAGE_SIZE)),
		q,
		sort,
		dir,
		statusFilter,
	};
};

export const actions: Actions = {
	ban: async (event) => {
		requireAdmin(event.locals);
		const formData = await event.request.formData();
		const command = commandFields(formData, ['userId']);
		if (!command.ok) return fail(400, { message: 'User ID required' });
		const { userId } = command.fields;
		const banReasonValue = formData.get('banReason');
		const banReason = typeof banReasonValue === 'string' ? banReasonValue : null;

		if (userId === event.locals.user?.id) {
			return fail(400, { message: 'You cannot ban your own account.' });
		}

		try {
			// Direct write, not auth.api.banUser: the admin() plugin that provided
			// that endpoint is deliberately not enabled (see auth/index.ts).
			await db
				.update(user)
				.set({ banned: true, bannedAt: new Date(), banReason: banReason || null })
				.where(eq(user.id, userId));

			// Drop live sessions, then stamp the revocation epoch — the row delete
			// alone would not bite for up to SESSION_COOKIE_MAX_AGE, so a banned
			// user would keep browsing for 5 minutes. No token is spared here.
			await db.delete(sessionTable).where(eq(sessionTable.userId, userId));
			await stampRevocation(userId);

			const ctx = getAuditContext(event.locals.user, event.getClientAddress());
			await recordAuditEvent({
				...ctx,
				action: 'user.ban',
				targetType: 'user',
				targetId: userId,
				detail: { banReason: banReason || null },
			});

			return { success: true, message: 'User banned.' };
		} catch (e) {
			console.error('[admin:users] ban failed:', describeFailure(e));
			return fail(500, { message: 'Failed to ban user.' });
		}
	},

	unban: async (event) => {
		requireAdmin(event.locals);
		const command = await readCommandFields(event.request, ['userId']);
		if (!command.ok) return fail(400, { message: 'User ID required' });
		const { userId } = command.fields;

		try {
			await db.update(user).set({ banned: false, bannedAt: null, banReason: null }).where(eq(user.id, userId));

			// Clear the epoch so the user can mint a fresh session immediately.
			await clearRevocation(userId);

			const ctx = getAuditContext(event.locals.user, event.getClientAddress());
			await recordAuditEvent({
				...ctx,
				action: 'user.unban',
				targetType: 'user',
				targetId: userId,
			});

			return { success: true, message: 'User unbanned.' };
		} catch (e) {
			console.error('[admin:users] unban failed:', describeFailure(e));
			return fail(500, { message: 'Failed to unban user.' });
		}
	},
};
