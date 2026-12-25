import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core';
import type { TableEnding } from './coverage';

export type TableShape = ReturnType<typeof getTableConfig>;

export const tableName = (table: TableShape) => `${table.schema}.${table.name}`;

const cascades = (table: TableShape) =>
	table.foreignKeys
		.filter((key) => key.onDelete === 'cascade')
		.map((key) => {
			const { columns, foreignTable } = key.reference();
			return {
				parent: tableName(getTableConfig(foreignTable as PgTable)),
				everyRowHasParent: columns.every((column) => column.notNull),
			};
		});

export const mandatoryParents = (table: TableShape) =>
	cascades(table)
		.filter((cascade) => cascade.everyRowHasParent)
		.map((cascade) => cascade.parent);

export const cascadeBound = (table: TableShape) => mandatoryParents(table).length > 0;

export const mayLackEveryParent = (table: TableShape) => cascades(table).length > 0 && !cascadeBound(table);

export const withoutEnding = (tables: TableShape[], endings: ReadonlySet<string>) =>
	tables.filter((table) => !cascadeBound(table) && !endings.has(tableName(table))).map(tableName);

export const optionalParentEndings = {
	'auth.device_sign_in': {
		kind: 'swept',
		job: 'session-cleanup',
		note: 'A code nobody claimed has no approver. The daily sweep deletes every row a day past its expiry.',
	},
	'showcase.cross_device_challenge': {
		kind: 'swept',
		job: 'session-cleanup',
		note: 'A sign-in challenge has no account yet. The daily sweep deletes expired ones, one bounded batch per run.',
	},
	'auth.oauth_client': {
		kind: 'unbounded',
		note: 'A client that registers without a signed-in account has no owner, and nothing deletes it.',
		finding: 'P-20',
	},
	'feedback.feedback': {
		kind: 'unbounded',
		note: 'Anonymous feedback, and a row kept after its author’s erasure, ends only when an admin deletes it or purges closed rows. An open anonymous row stays.',
		finding: 'P-20',
	},
} as const satisfies Record<string, TableEnding>;
