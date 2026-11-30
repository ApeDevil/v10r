/**
 * Every `*_id` column without a foreign key is declared in `softReferences` with what it points
 * at and why it is unconstrained (P-19). A new one without an entry fails here: it is either a
 * missing FK or a soft reference that must say its lifetime.
 */
import { is } from 'drizzle-orm';
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import * as schema from './schema/index.ts';
import { softReferences } from './soft-references';

function unconstrainedIdColumns(): string[] {
	const out: string[] = [];
	for (const value of Object.values(schema)) {
		if (!is(value, PgTable)) continue;
		const c = getTableConfig(value);
		const referencing = new Set(c.foreignKeys.flatMap((f) => f.reference().columns.map((col) => col.name)));
		const primary = new Set([
			...c.columns.filter((col) => col.primary).map((col) => col.name),
			...c.primaryKeys.flatMap((p) => p.columns.map((col) => col.name)),
		]);
		for (const col of c.columns) {
			if (col.name.endsWith('_id') && !referencing.has(col.name) && !primary.has(col.name)) {
				out.push(`${c.schema}.${c.name}.${col.name}`);
			}
		}
	}
	return out.sort();
}

describe('soft references', () => {
	it('declares every unconstrained *_id column, and nothing else', () => {
		expect(Object.keys(softReferences).sort()).toEqual(unconstrainedIdColumns());
	});

	it('gives every soft reference its referent and every entry a reason', () => {
		for (const [column, ref] of Object.entries(softReferences)) {
			expect(ref.note.length, column).toBeGreaterThan(8);
			if (ref.kind === 'soft') expect(ref.referent, column).toMatch(/^\w+\.\w+\.\w+$/);
		}
	});
});
