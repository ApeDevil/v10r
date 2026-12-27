import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AROUND_THE_REVOCATION, decisionsAroundOneRevocation, ENTRY_TABLE, publishing } from './same-decision.fixture';

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('./db');
	return { db: (await createTestDb()).db };
});

const { db } = await import('#lib/server/db/index.ts');
const example = publishing(db);
const { formAction, apiEndpoint, actionThatTrustsTheStartOfTheRequest, endpointThatAnnouncesBeforeItAsks } = example;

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
