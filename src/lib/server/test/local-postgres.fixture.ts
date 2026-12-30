import { type ChildProcess, spawn } from 'node:child_process';
import { chownSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { neonConfig, Pool } from '@neondatabase/serverless';
import { generateDrizzleJson, generateMigration } from 'drizzle-kit/api';
import { drizzle, type NeonDatabase } from 'drizzle-orm/neon-serverless';
import {
	createCluster,
	SOCKET_FILE,
	SUPERUSER,
	serverAccount,
	serverPrograms,
	socketTransport,
} from './postgres-server.ts';

const START_DEADLINE_MS = 15_000;
const WAIT_DEADLINE_MS = 10_000;
const POLL_MS = 20;

export interface PostgresServer<Schema extends Record<string, unknown>> {
	/** What the server itself answers, such as `16.4`. */
	version: string;
	/** The production driver over a pool: transactions open at the same time hold different connections. */
	db: NeonDatabase<Schema> & { $client: Pool };
	/** Resolves once the server reports that connection as waiting for a lock; no sleep stands in for it. */
	untilWaitingForLock(backendPid: number): Promise<void>;
	close(): Promise<void>;
}

async function until(isTrue: () => Promise<boolean>, deadlineMs: number, failure: () => string): Promise<void> {
	const deadline = performance.now() + deadlineMs;
	while (!(await isTrue())) {
		if (performance.now() > deadline) throw new Error(failure());
		await new Promise((resolve) => setTimeout(resolve, POLL_MS));
	}
}

/**
 * A throwaway PostgreSQL server on a Unix socket in a temporary folder, holding the tables in `schema`.
 * It takes no connection string.
 */
export async function startLocalPostgres<Schema extends Record<string, unknown>>(
	schema: Schema,
): Promise<PostgresServer<Schema>> {
	const programs = serverPrograms();
	const account = serverAccount();
	const folder = mkdtempSync(join(tmpdir(), 'v10r-postgres-'));
	if (account) chownSync(folder, account.uid, account.gid);
	const data = join(folder, 'data');
	let server: ChildProcess | undefined;
	let pool: Pool | undefined;
	let serverLog = '';

	const close = async () => {
		await pool?.end();
		if (server?.pid && server.exitCode === null) {
			const exited = new Promise((resolve) => server?.once('exit', resolve));
			server.kill('SIGINT');
			await exited;
		}
		rmSync(folder, { recursive: true, force: true });
	};

	try {
		createCluster(data);
		server = spawn(join(programs, 'postgres'), ['-D', data, '-k', folder, '-c', 'listen_addresses=', '-F'], {
			...account,
			cwd: folder,
			stdio: ['ignore', 'ignore', 'pipe'],
		});
		server.stderr?.on('data', (chunk) => {
			serverLog += chunk;
		});

		neonConfig.webSocketConstructor = socketTransport(join(folder, SOCKET_FILE)) as never;
		neonConfig.poolQueryViaFetch = false;
		neonConfig.pipelineConnect = false;
		const connections = new Pool({ host: 'disposable.invalid', user: SUPERUSER, database: 'postgres' });
		connections.on('error', () => {});
		pool = connections;
		await until(
			() =>
				connections.query('SELECT 1').then(
					() => true,
					() => false,
				),
			START_DEADLINE_MS,
			() => `The local PostgreSQL server did not start: ${serverLog}`,
		);

		for (const statement of await generateMigration(generateDrizzleJson({}), generateDrizzleJson(schema))) {
			await connections.query(statement);
		}
		const { rows } = await connections.query<{ server_version: string }>('SHOW server_version');

		return {
			version: rows[0].server_version,
			db: drizzle(connections, { schema }),
			untilWaitingForLock: (backendPid) =>
				until(
					async () => {
						const { rowCount } = await connections.query(
							"SELECT 1 FROM pg_stat_activity WHERE pid = $1 AND wait_event_type = 'Lock'",
							[backendPid],
						);
						return rowCount === 1;
					},
					WAIT_DEADLINE_MS,
					() => `Connection ${backendPid} never waited for a lock.`,
				),
			close,
		};
	} catch (cause) {
		await close();
		throw cause;
	}
}
