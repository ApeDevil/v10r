import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { actionThatTrustsTheStartOfTheRequest, endpointThatAnnouncesBeforeItAsks } from './planted-faults.fixture';
import * as adapters from './same-decision.adapter';
import { AROUND_THE_REVOCATION, decisionsAroundOneRevocation, ENTRY_TABLE, publishing } from './same-decision.fixture';

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('./db');
	return { db: (await createTestDb()).db };
});

const { db } = await import('#lib/server/db/index.ts');
const example = publishing(db, await import('#lib/server/auth/grants.ts'));
const formAction = adapters.formAction(example.publishEntry);
const apiEndpoint = adapters.apiEndpoint(example.publishEntry);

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
			actionThatTrustsTheStartOfTheRequest(example),
			apiEndpoint,
		]);

		expect(endpoint).toEqual(AROUND_THE_REVOCATION);
		expect(action).toEqual({
			...AROUND_THE_REVOCATION,
			'begun before it, decided after it': AROUND_THE_REVOCATION['before it'],
		});
	});

	it('exposes an endpoint that refuses correctly but has already announced the entry', async () => {
		const [action, endpoint] = await decisionsAroundOneRevocation(example, [
			formAction,
			endpointThatAnnouncesBeforeItAsks(example),
		]);
		const refusedTooLate = { answer: 'refused', stored: [], announced: ['entry'] };

		expect(action).toEqual(AROUND_THE_REVOCATION);
		expect(endpoint).toEqual({
			'before it': { ...AROUND_THE_REVOCATION['before it'], announced: ['entry', 'entry'] },
			'begun before it, decided after it': refusedTooLate,
			'begun after it': refusedTooLate,
		});
	});
});
