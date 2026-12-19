import { Pool, type PoolClient } from '@neondatabase/serverless';
import type { PaymentSqlQueries, PaymentSqlSession } from './sql-payment-store';

const SANDBOX_POOL_SIZE = 2;

function queriesOf(client: PoolClient): PaymentSqlQueries {
	return {
		async query<T>(sql: string, params?: unknown[]) {
			const result = await client.query(sql, params);
			return { rows: result.rows as T[] };
		},
		exec: (sql: string) => client.query(sql),
	};
}

async function withClient<T>(pool: Pool, work: (client: PoolClient) => Promise<T>): Promise<T> {
	const client = await pool.connect();
	try {
		return await work(client);
	} finally {
		client.release();
	}
}

export function createNeonPaymentSession(connectionString: string): PaymentSqlSession {
	const pool = new Pool({ connectionString, max: SANDBOX_POOL_SIZE });
	return {
		query: (sql, params) => withClient(pool, (client) => queriesOf(client).query(sql, params)),
		exec: (sql) => withClient(pool, (client) => client.query(sql)),
		transaction: (work) =>
			withClient(pool, async (client) => {
				await client.query('BEGIN');
				try {
					const result = await work(queriesOf(client));
					await client.query('COMMIT');
					return result;
				} catch (error) {
					await client.query('ROLLBACK');
					throw error;
				}
			}),
	};
}
