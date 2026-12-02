import { sql } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import * as schema from '#lib/server/db/schema/index.ts';
import { describeFailure } from '#lib/server/errors/index.ts';
import {
	computePercentage,
	computeThreshold,
	type DependencyResult,
	FREE_TIER_LIMITS,
	type NeonMetrics,
	type NeonTableInfo,
} from './index';

/** The app's own namespaces — every `pgSchema()` the schema barrel exports, so this list cannot rot. */
const APP_NAMESPACES = Object.values(schema)
	.map((value) => (value && typeof value === 'object' && 'schemaName' in value ? String(value.schemaName) : null))
	.filter((name): name is string => name !== null);

export async function fetchNeonMetrics(): Promise<DependencyResult<NeonMetrics>> {
	const start = performance.now();

	try {
		const [sizeResult, tableResult] = await Promise.all([
			// Neon's limit counts the branch's logical size: every database on it, not only ours.
			db.execute(
				sql`SELECT COALESCE(SUM(pg_database_size(datname)), 0) AS total_bytes FROM pg_database WHERE NOT datistemplate`,
			),
			db.execute(sql`
				SELECT
					n.nspname AS schema_name,
					c.relname AS table_name,
					pg_total_relation_size(c.oid) AS total_bytes,
					s.n_live_tup AS live_rows,
					s.n_dead_tup AS dead_rows,
					s.last_autovacuum
				FROM pg_class c
				JOIN pg_namespace n ON n.oid = c.relnamespace
				LEFT JOIN pg_stat_user_tables s ON s.relid = c.oid
				WHERE c.relkind = 'r'
					AND n.nspname IN (${sql.join(
						APP_NAMESPACES.map((name) => sql`${name}`),
						sql`, `,
					)})
				ORDER BY pg_total_relation_size(c.oid) DESC
			`),
		]);

		const latencyMs = Math.round((performance.now() - start) * 100) / 100;

		const sizeRows = Array.isArray(sizeResult) ? sizeResult : sizeResult.rows;
		const totalBytes = Number((sizeRows[0] as Record<string, unknown>).total_bytes);

		const tableRows = Array.isArray(tableResult) ? tableResult : tableResult.rows;
		const tables: NeonTableInfo[] = (tableRows as Record<string, unknown>[]).map((row) => ({
			schema: row.schema_name as string,
			table: row.table_name as string,
			totalBytes: Number(row.total_bytes),
			liveRows: Number(row.live_rows ?? 0),
			deadRows: Number(row.dead_rows ?? 0),
			lastAutovacuum: row.last_autovacuum ? String(row.last_autovacuum) : null,
		}));

		const limitBytes = FREE_TIER_LIMITS.neon.storageBytes;

		return {
			status: 'ok',
			data: {
				totalBytes,
				limitBytes,
				percentage: computePercentage(totalBytes, limitBytes),
				threshold: computeThreshold(totalBytes, limitBytes),
				tables,
			},
			error: null,
			measuredAt: new Date().toISOString(),
			latencyMs,
		};
	} catch (err) {
		const latencyMs = Math.round((performance.now() - start) * 100) / 100;

		return {
			status: 'unavailable',
			data: null,
			error: describeFailure(err),
			measuredAt: new Date().toISOString(),
			latencyMs,
		};
	}
}
