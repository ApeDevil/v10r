/**
 * Every table ends somehow (P-20): it is in the retention schedule, it cascades with a parent,
 * or `tableEndings` says how it ends (or that nothing does, and why). A new table that is in
 * none of the three fails here, before it can grow forever unnoticed.
 */
import { is } from 'drizzle-orm';
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import * as schema from '#lib/server/db/schema/index.ts';
import { jobs as JOBS } from '#lib/server/jobs/index.ts';
import { tableEndings } from './coverage';
import { retentionSchedule } from './schedule';

const tables = (Object.values(schema) as unknown[])
	.filter((v): v is PgTable => is(v, PgTable))
	.map((t) => getTableConfig(t));
const nameOf = (c: ReturnType<typeof getTableConfig>) => `${c.schema}.${c.name}`;
const scheduled = new Set<string>(retentionSchedule.map((r) => r.dataset));
const cascades = (c: ReturnType<typeof getTableConfig>) => c.foreignKeys.some((f) => f.onDelete === 'cascade');

describe('retention coverage', () => {
	it('every table is scheduled, cascade-bound, or has a declared ending', () => {
		const uncovered = tables
			.filter((c) => !scheduled.has(nameOf(c)) && !cascades(c) && !(nameOf(c) in tableEndings))
			.map(nameOf);
		expect(uncovered).toEqual([]);
	});

	it('declares an ending only where one is needed, and only for real tables', () => {
		const names = new Set(tables.map(nameOf));
		const declared = Object.keys(tableEndings);
		expect(declared.filter((n) => !names.has(n))).toEqual([]);
		const redundant = tables.filter((c) => nameOf(c) in tableEndings && (scheduled.has(nameOf(c)) || cascades(c)));
		expect(redundant.map(nameOf)).toEqual([]);
	});

	it('names an existing job for every sweep and a reason for every ending', () => {
		const jobs = new Set(Object.keys(JOBS));
		for (const [name, ending] of Object.entries(tableEndings)) {
			expect(ending.note.length, name).toBeGreaterThan(10);
			if (ending.kind === 'swept') expect(jobs.has(ending.job), `${name}: ${ending.job}`).toBe(true);
		}
	});
});
