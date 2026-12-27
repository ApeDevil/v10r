import type { PGlite } from '@electric-sql/pglite';
import { fail } from '@sveltejs/kit';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { requireAuth } from '#lib/server/http/guards.ts';
import * as adapters from './same-decision.adapter';
import {
	AROUND_THE_REVOCATION,
	decisionsAroundOneRevocation,
	ENTRY_TABLE,
	type EntryPoint,
	publishing,
} from './same-decision.fixture';

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('./db');
	return { db: (await createTestDb()).db };
});

const { db } = await import('#lib/server/db/index.ts');
const example = publishing(db, await import('#lib/server/auth/grants.ts'));
const formAction = adapters.formAction(example.publishEntry);
const apiEndpoint = adapters.apiEndpoint(example.publishEntry);

const actionThatTrustsTheStartOfTheRequest: EntryPoint = {
	accepts: 'form',
	handle: async ({ request, locals }) => {
		const { user } = requireAuth(locals);
		const title = String((await request.formData()).get('title'));
		if (!locals.grants?.includes('blog-author')) return fail(403, { error: 'not permitted' });
		await example.storeUnchecked(title, user.id);
		example.announce(title);
		return { published: true };
	},
};
const endpointThatAnnouncesBeforeItAsks = adapters.apiEndpoint((userId, title) => {
	example.announce(title);
	return example.publishEntry(userId, title);
});

beforeAll(async () => {
	await (db as unknown as { $client: PGlite }).$client.exec(ENTRY_TABLE);
});
beforeEach(() => example.startWithTheRight());

describe('one revocation, asked at two entry points', () => {
	it('gets the same decision from the form action and the API endpoint, and a refusal leaves nothing behind', async () => {
		expect(await decisionsAroundOneRevocation(example, [formAction, apiEndpoint])).toEqual([
			AROUND_THE_REVOCATION,
			AROUND_THE_REVOCATION,
		]);
	});

	it('exposes an action that trusts the right read when the request began', async () => {
		const [action, endpoint] = await decisionsAroundOneRevocation(example, [
			actionThatTrustsTheStartOfTheRequest,
			apiEndpoint,
		]);

		expect(endpoint).toEqual(AROUND_THE_REVOCATION);
		expect(action).toEqual({
			...AROUND_THE_REVOCATION,
			'begun before it, decided after it': { answer: 'allowed', stored: true, announced: true },
		});
	});

	it('exposes an endpoint that refuses correctly but has already announced the entry', async () => {
		const [action, endpoint] = await decisionsAroundOneRevocation(example, [
			formAction,
			endpointThatAnnouncesBeforeItAsks,
		]);
		const refusedTooLate = { answer: 'refused', stored: false, announced: true };

		expect(action).toEqual(AROUND_THE_REVOCATION);
		expect(endpoint).toEqual({
			...AROUND_THE_REVOCATION,
			'begun before it, decided after it': refusedTooLate,
			'begun after it': refusedTooLate,
		});
	});
});
