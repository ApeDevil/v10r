import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GROUPS, JUDGMENTS } from './judgments.ts';
import type { MatrixRow } from './matrix.ts';

const { rows } = JSON.parse(readFileSync(join(import.meta.dirname, 'matrix.json'), 'utf8')) as { rows: MatrixRow[] };

describe('the high-risk assurance matrix', () => {
	it('holds each judged claim once, with the judgment it was given', () => {
		expect(rows.map(({ id }) => id).sort()).toEqual(Object.keys(JUDGMENTS).sort());
		for (const { id, group, risk } of rows) expect({ id, group, risk }).toEqual({ id, ...pick(id) });
	});

	it('gives every claim a proof, or a gap with its risk and the way to close it', () => {
		for (const { id, group, outcome, proof, risk, gap, closes } of rows) {
			expect(GROUPS, id).toHaveProperty(group);
			if (outcome === 'gap') expect(gap, id).toBeTruthy();
			if (gap) expect([risk, closes], id).not.toContain(undefined);
			else expect(proof.length, id).toBeGreaterThan(0);
		}
	});
});

function pick(id: string) {
	const { group, risk } = JUDGMENTS[id] ?? {};
	return { group, risk };
}
