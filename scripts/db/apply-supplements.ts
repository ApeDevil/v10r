/**
 * Apply `src/lib/server/db/supplements.sql` (what the Drizzle schema cannot declare:
 * the append-only triggers) to the database `db:push` targets. Idempotent; part of `db:setup`.
 * Production gets it through its Stage 8B migration, never through this script.
 *
 *   bun run db:supplements
 */
import { readFileSync } from 'node:fs';
import { neonConfig, Pool } from '@neondatabase/serverless';

neonConfig.poolQueryViaFetch = true;

const url = process.env.NEON_DATABASE_URL_PROD;
if (!url) {
	console.error('NEON_DATABASE_URL_PROD is not set');
	process.exit(1);
}
const pool = new Pool({ connectionString: url });
try {
	await pool.query(readFileSync(new URL('../../src/lib/server/db/supplements.sql', import.meta.url), 'utf8'));
	console.log('[supplements] applied');
} finally {
	await pool.end();
}
