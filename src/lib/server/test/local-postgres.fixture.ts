import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { chownSync, existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { neonConfig, Pool } from '@neondatabase/serverless';
import { generateDrizzleJson, generateMigration } from 'drizzle-kit/api';
import { drizzle, type NeonDatabase } from 'drizzle-orm/neon-serverless';

const DEBIAN_SERVERS = '/usr/lib/postgresql';
const SUPERUSER = 'postgres';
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

function serverPrograms(): string {
	const newestFirst = existsSync(DEBIAN_SERVERS)
		? readdirSync(DEBIAN_SERVERS)
				.sort((a, b) => Number(b) - Number(a))
				.map((version) => join(DEBIAN_SERVERS, version, 'bin'))
		: [];
	const folders = [...(process.env.PATH ?? '').split(':').filter(Boolean), ...newestFirst];
	const found = folders.find((folder) => ['initdb', 'postgres'].every((program) => existsSync(join(folder, program))));
	if (!found) {
		throw new Error(
			'The postgres lane needs the PostgreSQL server programs (initdb, postgres) on PATH; nothing was proved.',
		);
	}
	return found;
}

/** PostgreSQL refuses to run as root, so root hands the server to the `postgres` account. */
function serverAccount(): { uid: number; gid: number } | undefined {
	if (process.getuid?.() !== 0) return undefined;
	const idOf = (flag: string) => Number(execFileSync('id', [flag, SUPERUSER], { encoding: 'utf8' }));
	return { uid: idOf('-u'), gid: idOf('-g') };
}

/** Carries the driver's bytes to one Unix socket whatever address it asks for, so no other database is reachable. */
function socketTransport(socketPath: string) {
	return class extends EventTarget {
		binaryType = 'arraybuffer';
		readonly #socket = net
			.createConnection(socketPath, () => this.dispatchEvent(new Event('open')))
			.on('data', (chunk) => this.dispatchEvent(new MessageEvent('message', { data: new Uint8Array(chunk).buffer })))
			.on('error', (cause) => this.dispatchEvent(Object.assign(new Event('error'), { message: cause.message })))
			.on('close', () => this.dispatchEvent(new Event('close')));

		get readyState() {
			return this.#socket.readyState === 'open' ? WebSocket.OPEN : WebSocket.CLOSED;
		}
		send(bytes: Uint8Array) {
			this.#socket.write(bytes);
		}
		close() {
			this.#socket.end();
		}
	};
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
		execFileSync(
			join(programs, 'initdb'),
			['-D', data, '-U', SUPERUSER, '-A', 'trust', '-E', 'UTF8', '--locale=C', '--no-sync'],
			{ ...account, cwd: folder, stdio: 'pipe' },
		);
		server = spawn(join(programs, 'postgres'), ['-D', data, '-k', folder, '-c', 'listen_addresses=', '-F'], {
			...account,
			cwd: folder,
			stdio: ['ignore', 'ignore', 'pipe'],
		});
		server.stderr?.on('data', (chunk) => {
			serverLog += chunk;
		});

		neonConfig.webSocketConstructor = socketTransport(join(folder, '.s.PGSQL.5432')) as never;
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
