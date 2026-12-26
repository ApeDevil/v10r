import { fail } from '@sveltejs/kit';
import * as m from '#lib/paraglide/messages.js';
import { classifyCacheError } from '#lib/server/cache/errors.ts';
import { commandFields } from '#lib/server/http/command-form.ts';
import {
	addToSortedSet,
	decrementCounter,
	deleteHashField,
	incrementCounter,
	popFromList,
	pushToList,
	removeFromSortedSet,
	setHashField,
	setString,
} from '#lib/server/showcases/cache/mutations.ts';
import { getEntryDetail, showcaseStats } from '#lib/server/showcases/cache/queries.ts';
import { sampleEntryDetail } from '#lib/server/showcases/cache/seed-entries.ts';
import { showcaseView } from '#lib/server/showcases/cache/showcase-view.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	const { entries, sample } = await showcaseView();
	return {
		title: 'Patterns - Cache - Showcases',
		entries,
		stats: showcaseStats(entries),
		sample,
		sampleNotice: sample ? m.showcase_db_cache_sample() : null,
	};
};

/** A free-text field: absent or a file reads as empty, never as a cast `null`. */
function formText(form: FormData, name: string): string {
	const value = form.get(name);
	return typeof value === 'string' ? value : '';
}

export const actions: Actions = {
	inspect: async ({ request }) => {
		const formData = await request.formData();
		const command = commandFields(formData, ['key']);
		if (!command.ok) return fail(400, { message: 'No key specified.' });
		const { key } = command.fields;

		try {
			const detail = await getEntryDetail(key);
			if (!detail) return fail(404, { message: 'Key not found.' });
			return { success: true, detail };
		} catch {
			const detail = sampleEntryDetail(key);
			return detail ? { success: true, detail } : fail(500, { message: 'Inspect failed.' });
		}
	},

	setString: async ({ request }) => {
		const formData = await request.formData();
		const key = formText(formData, 'key');
		const value = formText(formData, 'value');
		const ttlStr = formText(formData, 'ttl');
		if (!key || !value) return fail(400, { message: 'Key and value are required.' });

		try {
			const ttl = ttlStr ? parseInt(ttlStr, 10) : undefined;
			await setString(key, value, ttl);
			return { success: true, message: `Set "${key}" successfully.` };
		} catch (err) {
			const cacheErr = classifyCacheError(err);
			return fail(400, { message: cacheErr.message });
		}
	},

	increment: async ({ request }) => {
		const formData = await request.formData();
		const command = commandFields(formData, ['key']);
		if (!command.ok) return fail(400, { message: 'No key specified.' });
		const { key } = command.fields;
		const amount = parseInt(formText(formData, 'amount'), 10) || 1;

		try {
			await incrementCounter(key, amount);
			return { success: true };
		} catch (err) {
			const cacheErr = classifyCacheError(err);
			return fail(400, { message: cacheErr.message });
		}
	},

	decrement: async ({ request }) => {
		const formData = await request.formData();
		const command = commandFields(formData, ['key']);
		if (!command.ok) return fail(400, { message: 'No key specified.' });
		const { key } = command.fields;
		const amount = parseInt(formText(formData, 'amount'), 10) || 1;

		try {
			await decrementCounter(key, amount);
			return { success: true };
		} catch (err) {
			const cacheErr = classifyCacheError(err);
			return fail(400, { message: cacheErr.message });
		}
	},

	setField: async ({ request }) => {
		const formData = await request.formData();
		const key = formText(formData, 'key');
		const field = formText(formData, 'field');
		const value = formText(formData, 'value');
		if (!key || !field || !value) return fail(400, { message: 'Key, field, and value are required.' });

		try {
			await setHashField(key, field, value);
			return { success: true, message: `Set ${field} on "${key}".` };
		} catch (err) {
			const cacheErr = classifyCacheError(err);
			return fail(400, { message: cacheErr.message });
		}
	},

	deleteField: async ({ request }) => {
		const formData = await request.formData();
		const command = commandFields(formData, ['key', 'field']);
		if (!command.ok) return fail(400, { message: 'Key and field are required.' });
		const { key, field } = command.fields;

		try {
			await deleteHashField(key, field);
			return { success: true, message: `Deleted field ${field} from "${key}".` };
		} catch (err) {
			const cacheErr = classifyCacheError(err);
			return fail(400, { message: cacheErr.message });
		}
	},

	addMember: async ({ request }) => {
		const formData = await request.formData();
		const key = formText(formData, 'key');
		const member = formText(formData, 'member');
		const score = parseFloat(formText(formData, 'score'));
		if (!key || !member || Number.isNaN(score)) return fail(400, { message: 'Key, member, and score are required.' });

		try {
			await addToSortedSet(key, member, score);
			return { success: true, message: `Added "${member}" with score ${score}.` };
		} catch (err) {
			const cacheErr = classifyCacheError(err);
			return fail(400, { message: cacheErr.message });
		}
	},

	removeMember: async ({ request }) => {
		const formData = await request.formData();
		const command = commandFields(formData, ['key', 'member']);
		if (!command.ok) return fail(400, { message: 'Key and member are required.' });
		const { key, member } = command.fields;

		try {
			await removeFromSortedSet(key, member);
			return { success: true, message: `Removed "${member}".` };
		} catch (err) {
			const cacheErr = classifyCacheError(err);
			return fail(400, { message: cacheErr.message });
		}
	},

	pushItem: async ({ request }) => {
		const formData = await request.formData();
		const key = formText(formData, 'key');
		const value = formText(formData, 'value');
		const side = (formData.get('side') as 'left' | 'right') || 'right';
		if (!key || !value) return fail(400, { message: 'Key and value are required.' });

		try {
			await pushToList(key, value, side);
			return { success: true, message: `Pushed to ${side} of "${key}".` };
		} catch (err) {
			const cacheErr = classifyCacheError(err);
			return fail(400, { message: cacheErr.message });
		}
	},

	popItem: async ({ request }) => {
		const formData = await request.formData();
		const command = commandFields(formData, ['key']);
		if (!command.ok) return fail(400, { message: 'Key is required.' });
		const { key } = command.fields;
		const side = (formData.get('side') as 'left' | 'right') || 'left';

		try {
			const value = await popFromList(key, side);
			return {
				success: true,
				message: value ? `Popped "${value}" from ${side}.` : 'List is empty.',
			};
		} catch (err) {
			const cacheErr = classifyCacheError(err);
			return fail(400, { message: cacheErr.message });
		}
	},
};

export const prerender = false;
