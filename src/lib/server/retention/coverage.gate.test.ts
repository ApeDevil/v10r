/**
 * Every table ends somehow (P-20): it is in the retention schedule, it cascades with a parent
 * every row must have, or a declared ending says how it ends (or that nothing does, and why).
 * A new table that is in none of the three fails here, before it can grow forever unnoticed.
 */
import { is } from 'drizzle-orm';
import { foreignKey, getTableConfig, PgTable, pgSchema, text, unique } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import * as schema from '#lib/server/db/schema/index.ts';
import { jobs as JOBS } from '#lib/server/jobs/index.ts';
import { type TableEnding, tableEndings } from './coverage';
import {
	cascadeBound,
	mandatoryParents,
	mayLackEveryParent,
	optionalParentEndings,
	tableName,
	withoutEnding,
} from './coverage.fixture';
import { retentionSchedule } from './schedule';

const tables = (Object.values(schema) as unknown[])
	.filter((v): v is PgTable => is(v, PgTable))
	.map((t) => getTableConfig(t));
const scheduled = new Set<string>(retentionSchedule.filter((r) => r.action === 'delete').map((r) => r.dataset));
const declared: Record<string, TableEnding> = { ...tableEndings, ...optionalParentEndings };
const endings = new Set([...scheduled, ...Object.keys(declared)]);

describe('retention coverage', () => {
	it('every table is scheduled for deletion, bound to a mandatory parent, or has a declared ending', () => {
		expect(withoutEnding(tables, endings)).toEqual([]);
	});

	it('declares an ending only where one is needed, and only for real tables', () => {
		const names = new Set(tables.map(tableName));
		expect(Object.keys(tableEndings).filter((n) => !names.has(n))).toEqual([]);
		const redundant = tables.filter(
			(t) => tableName(t) in tableEndings && (scheduled.has(tableName(t)) || cascadeBound(t) || mayLackEveryParent(t)),
		);
		expect(redundant.map(tableName)).toEqual([]);
	});

	it('states an ending for exactly the tables whose rows may lack every cascading parent', () => {
		const optional = tables.filter((t) => mayLackEveryParent(t) && !scheduled.has(tableName(t))).map(tableName);
		expect(Object.keys(optionalParentEndings).sort()).toEqual(optional.sort());
	});

	it('names an existing job for every sweep and a reason for every ending', () => {
		const jobs = new Set(Object.keys(JOBS));
		for (const [name, ending] of Object.entries(declared)) {
			expect(ending.note.length, name).toBeGreaterThan(10);
			if (ending.kind === 'swept') expect(jobs.has(ending.job), `${name}: ${ending.job}`).toBe(true);
		}
	});

	it('lists every table whose mandatory parents may themselves never end because of an optional parent', () => {
		const gaps = new Set(
			Object.entries<TableEnding>(optionalParentEndings)
				.filter(([, ending]) => ending.kind === 'unbounded')
				.map(([name]) => name),
		);
		const neverEnds = (name: string) =>
			!scheduled.has(name) && ['unbounded', 'bounded'].includes(declared[name]?.kind ?? '');
		const inherited = tables.filter((t) => {
			const parents = mandatoryParents(t);
			return !endings.has(tableName(t)) && parents.some((p) => gaps.has(p)) && parents.every(neverEnds);
		});
		expect(inherited.map(tableName).sort()).toEqual([
			'auth.oauth_access_token',
			'auth.oauth_client_resource',
			'auth.oauth_consent',
			'feedback.development',
		]);
	});
});

describe('a cascade counts only when every row has the parent', () => {
	const specimen = pgSchema('specimen');
	const parent = specimen.table('parent', { id: text('id').primaryKey(), owner: text('owner').notNull() }, (t) => [
		unique().on(t.id, t.owner),
	]);
	const parentId = () => text('parent_id').references(() => parent.id, { onDelete: 'cascade' });
	const mandatory = getTableConfig(specimen.table('mandatory', { parentId: parentId().notNull() }));
	const optional = getTableConfig(specimen.table('optional', { parentId: parentId() }));
	const detached = getTableConfig(
		specimen.table('detached', {
			parentId: text('parent_id')
				.notNull()
				.references(() => parent.id, { onDelete: 'restrict' }),
		}),
	);
	const partlyOptional = getTableConfig(
		specimen.table('partly_optional', { parentId: text('parent_id'), owner: text('owner').notNull() }, (t) => [
			foreignKey({ columns: [t.parentId, t.owner], foreignColumns: [parent.id, parent.owner] }).onDelete('cascade'),
		]),
	);
	const eitherParent = getTableConfig(
		specimen.table('either_parent', {
			parentId: parentId(),
			ownerId: text('owner_id')
				.notNull()
				.references(() => parent.id, { onDelete: 'cascade' }),
		}),
	);

	it('fails an optional key, a composite key with one optional column, and a key that does not cascade', () => {
		expect(withoutEnding([optional, partlyOptional, detached], new Set())).toEqual([
			'specimen.optional',
			'specimen.partly_optional',
			'specimen.detached',
		]);
	});

	it('passes a mandatory key, alone or beside an optional one', () => {
		expect(withoutEnding([mandatory, eitherParent], new Set())).toEqual([]);
	});

	it('passes an optional key once another ending is stated', () => {
		expect(withoutEnding([optional], new Set(['specimen.optional']))).toEqual([]);
	});
});
