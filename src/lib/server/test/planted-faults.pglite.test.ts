import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
	alarmsFor,
	conflictedEditsAreKept,
	deletedNotesStayDeleted,
	type Guarantee,
	revokedRightStopsEveryEntryPoint,
	withdrawnContentStaysGone,
} from './planted-faults.fixture';
import { REPLAY_TABLES } from './replay-after-deletion.fixture';
import { ENTRY_TABLE, publishing } from './same-decision.fixture';

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('./db');
	return { db: (await createTestDb()).db };
});

const { db } = await import('#lib/server/db/index.ts');
const example = publishing(db, await import('#lib/server/auth/grants.ts'));

beforeAll(async () => {
	await (db as unknown as { $client: PGlite }).$client.exec(ENTRY_TABLE + REPLAY_TABLES);
});

function describeGuarantee<Variant>(name: string, guarantee: Guarantee<Variant>): void {
	const { correct, faulty, checks } = guarantee;

	describe(name, () => {
		it.each(Object.keys(correct))('raises no alarm for the correct variant: %s', async (variant) => {
			expect(await alarmsFor(guarantee, correct[variant])).toEqual([]);
		});

		it.each(Object.keys(faulty))('is noticed, and by the expected checks only: %s', async (fault) => {
			const { variant, noticedBy } = faulty[fault];
			expect(noticedBy).not.toEqual([]);
			expect((await alarmsFor(guarantee, variant)).sort()).toEqual([...noticedBy].sort());
		});

		it('has a fault for every check', () => {
			const noticing = new Set(Object.values(faulty).flatMap(({ noticedBy }) => noticedBy));
			expect([...noticing].sort()).toEqual(Object.keys(checks).sort());
		});
	});
}

describeGuarantee('withdrawn content stays gone', withdrawnContentStaysGone);
describeGuarantee('a deleted note stays deleted', deletedNotesStayDeleted(db));
describeGuarantee('a revoked right stops every entry point', revokedRightStopsEveryEntryPoint(db, example));
describeGuarantee('edits in a conflict are kept', conflictedEditsAreKept);
