import { fail } from '@sveltejs/kit';
import { CACHE_PAGE_SIZE } from '#lib/server/admin/config.ts';
import { getAuditContext, recordAuditEvent } from '#lib/server/admin/index.ts';
import {
	adminDeleteKey,
	adminFlushByPrefix,
	adminInvalidateInProcessCaches,
} from '#lib/server/cache/admin/mutations.ts';
import {
	getAllKeys,
	getCacheOverview,
	getInProcessCacheStatus,
	getKeyDetail,
} from '#lib/server/cache/admin/queries.ts';
import { commandFields } from '#lib/server/http/command-form.ts';
import { safeDeferPromise } from '#lib/server/http/defer.ts';
import { requireAdmin } from '#lib/server/http/guards.ts';
import { readPage } from '#lib/server/http/pagination.ts';
import type { Actions, PageServerLoad } from './$types';

const ALLOWED_FLUSH_PREFIXES = ['showcase:', 'ratelimit:'];

export const load: PageServerLoad = async ({ url, locals }) => {
	requireAdmin(locals);

	const prefix = url.searchParams.get('prefix') || '';
	const page = readPage(url);

	let overview: Awaited<ReturnType<typeof getCacheOverview>> | null;
	let inProcessStatus: ReturnType<typeof getInProcessCacheStatus>;
	try {
		[overview, inProcessStatus] = await Promise.all([getCacheOverview(), Promise.resolve(getInProcessCacheStatus())]);
	} catch {
		overview = null;
		inProcessStatus = getInProcessCacheStatus();
	}

	return {
		title: 'Cache Inspector',
		overview,
		inProcessStatus,
		filters: { prefix, page },
		keys: safeDeferPromise(
			getAllKeys(prefix || undefined).then((allKeys) => {
				const start = (page - 1) * CACHE_PAGE_SIZE;
				const entries = allKeys.slice(start, start + CACHE_PAGE_SIZE);
				return {
					entries,
					total: allKeys.length,
					totalPages: Math.max(1, Math.ceil(allKeys.length / CACHE_PAGE_SIZE)),
				};
			}),
			{ entries: [], total: 0, totalPages: 1 },
		),
	};
};

/** A free-text field: absent or a file reads as empty, never as a cast `null`. */
function formText(form: FormData, name: string): string {
	const value = form.get(name);
	return typeof value === 'string' ? value : '';
}

export const actions: Actions = {
	deleteKey: async (event) => {
		requireAdmin(event.locals);
		const formData = await event.request.formData();
		const command = commandFields(formData, ['key']);
		if (!command.ok) return fail(400, { message: 'Key required' });
		const { key } = command.fields;

		const deleted = await adminDeleteKey(key);
		if (!deleted) return fail(404, { message: 'Key not found' });

		const ctx = getAuditContext(event.locals.user, event.getClientAddress());
		await recordAuditEvent({
			...ctx,
			action: 'cache.key.delete',
			targetType: 'redis_key',
			targetId: key,
		});

		return { success: true, message: `Deleted key "${key}".` };
	},

	flushPrefix: async (event) => {
		requireAdmin(event.locals);
		const formData = await event.request.formData();
		const prefix = formText(formData, 'prefix');

		if (!prefix || !ALLOWED_FLUSH_PREFIXES.includes(prefix)) {
			return fail(400, { message: `Invalid prefix. Allowed: ${ALLOWED_FLUSH_PREFIXES.join(', ')}` });
		}

		const count = await adminFlushByPrefix(prefix);

		const ctx = getAuditContext(event.locals.user, event.getClientAddress());
		await recordAuditEvent({
			...ctx,
			action: 'cache.flush',
			targetType: 'redis_prefix',
			targetId: prefix,
			detail: { count },
		});

		return { success: true, message: `Flushed ${count} key(s) with prefix "${prefix}".` };
	},

	invalidateInProcess: async (event) => {
		requireAdmin(event.locals);

		adminInvalidateInProcessCaches();

		const ctx = getAuditContext(event.locals.user, event.getClientAddress());
		await recordAuditEvent({
			...ctx,
			action: 'cache.invalidate_in_process',
			targetType: 'cache',
			targetId: 'in_process',
		});

		return { success: true, message: 'In-process caches invalidated.' };
	},

	inspectKey: async (event) => {
		requireAdmin(event.locals);
		const formData = await event.request.formData();
		const command = commandFields(formData, ['key']);
		if (!command.ok) return fail(400, { message: 'Key required' });
		const { key } = command.fields;

		const detail = await getKeyDetail(key);
		if (!detail) return fail(404, { message: 'Key not found' });

		return { success: true, detail };
	},
};
