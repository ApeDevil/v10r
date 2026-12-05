import { fail } from '@sveltejs/kit';
import { ipLimitKey } from '#lib/server/abuse/index.ts';
import { classifyCacheError } from '#lib/server/cache/errors.ts';
import { commandFields } from '#lib/server/http/command-form.ts';
import { setString, slideTtl } from '#lib/server/showcases/cache/mutations.ts';
import { checkRateLimit, getTtlSnapshot, listShowcaseEntries } from '#lib/server/showcases/cache/queries.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	try {
		const allEntries = await listShowcaseEntries();
		// Filter to TTL entries (those with positive TTL or the ttl: namespace). The listing already
		// carries each TTL: no second command per key.
		const snapshots = allEntries
			.filter((e) => e.key.includes(':ttl:') || e.ttl > 0)
			.map((e) => ({ key: e.key, remainingSeconds: e.ttl, isExpired: e.ttl === -2 }));

		return { title: 'Ephemeral - Cache - Showcases', snapshots };
	} catch (err) {
		const cacheErr = classifyCacheError(err);
		return { snapshots: [], error: cacheErr.message };
	}
};

/** A free-text field: absent or a file reads as empty, never as a cast `null`. */
function formText(form: FormData, name: string): string {
	const value = form.get(name);
	return typeof value === 'string' ? value : '';
}

export const actions: Actions = {
	createTtl: async ({ request }) => {
		const formData = await request.formData();
		const key = formText(formData, 'key');
		const value = formText(formData, 'value');
		const ttl = parseInt(formText(formData, 'ttl'), 10);
		if (!key || !value || Number.isNaN(ttl) || ttl <= 0) {
			return fail(400, { message: 'Key, value, and positive TTL are required.' });
		}

		try {
			await setString(key, value, ttl);
			return { success: true, message: `Created "${key}" with ${ttl}s TTL.` };
		} catch (err) {
			const cacheErr = classifyCacheError(err);
			return fail(400, { message: cacheErr.message });
		}
	},

	refreshTtl: async ({ request }) => {
		const formData = await request.formData();
		const command = commandFields(formData, ['key']);
		if (!command.ok) return fail(400, { message: 'No key specified.' });
		const { key } = command.fields;
		const seconds = parseInt(formText(formData, 'seconds'), 10) || 300;

		try {
			const beforeSnapshot = await getTtlSnapshot(key);
			const newTtl = await slideTtl(key, seconds);
			const afterSnapshot = await getTtlSnapshot(key);
			return {
				success: true,
				before: beforeSnapshot,
				after: afterSnapshot,
				message: `TTL refreshed from ${beforeSnapshot.remainingSeconds}s to ${newTtl}s.`,
			};
		} catch (err) {
			const cacheErr = classifyCacheError(err);
			return fail(400, { message: cacheErr.message });
		}
	},

	/**
	 * The bucket key, the limit and the window all used to come from this form
	 * body on an anonymous public page — a rate limiter the caller could ask to
	 * let them through, and unbounded Redis key cardinality besides. All three
	 * are now server-decided; the demo still shows a real window filling up,
	 * against the caller's own /64.
	 */
	rateCheck: async ({ locals, getClientAddress }) => {
		try {
			const result = await checkRateLimit(ipLimitKey(locals.clientIp ?? getClientAddress()));
			return { success: true, rateLimit: result };
		} catch {
			return fail(500, { message: 'Rate limit check failed.' });
		}
	},
};

export const prerender = false;
