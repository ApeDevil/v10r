import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readReviews, reconcile } from './reconcile.ts';

const { records } = JSON.parse(readFileSync(join(import.meta.dirname, 'reconciliation.json'), 'utf8')) as {
	records: ReturnType<typeof reconcile>;
};
const { review, adoptions } = readReviews();

describe('the reconciled library', () => {
	it('holds each reviewed record once, with the state and trial its own result gives', () => {
		const cards = records.map(({ id }) => ({ id }));
		expect(new Set(cards.map(({ id }) => id)).size).toBe(records.length);
		expect(records.map(({ id }) => id).sort()).toEqual(review.map(({ id }: { id: string }) => id).sort());
		expect(records.map((row) => ({ ...row, corrected: [] }))).toEqual(reconcile(cards, cards, review, adoptions));
	});

	it('names the changed parts of a card and refuses a card nobody reviewed', () => {
		const states = [{ id: 'kept', state: 'verified retained' }];
		const read = { 'one-adoption': [{ id: 'kept', reviewed: 'read-through', trial: 'none' }] };
		const [row] = reconcile([{ id: 'kept', risk: 'a' }], [{ id: 'kept', risk: 'b' }], states, read);
		expect(row?.corrected).toEqual(['risk']);
		expect(() => reconcile([], [{ id: 'new' }], states, read)).toThrow('new: not in the review ledger');
	});
});
