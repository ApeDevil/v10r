import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chownSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { neonConfig, Pool } from '@neondatabase/serverless';
import { generateDrizzleJson, generateMigration } from 'drizzle-kit/api';
import { drizzle } from 'drizzle-orm/neon-serverless';
import * as schema from '../../src/lib/server/db/schema/index.ts';
import {
	createCluster,
	SOCKET_FILE,
	SUPERUSER,
	serverAccount,
	serverPrograms,
	socketTransport,
} from '../../src/lib/server/test/postgres-server.ts';
import { CHECKOUT, DATABASE_PASSWORD, type WorldPlaces, worldPlaces } from './world-places.ts';

const KILLED_SERVER_MS = 15_000;
const POLL_MS = 100;
const SUPPLEMENTS = join(CHECKOUT, 'src/lib/server/db/supplements.sql');

/** The local world's database, for a script that seeds it or checks what the site wrote. Close it with `$client.end()`. */
export function openWorldDatabase(places: WorldPlaces = worldPlaces()) {
	neonConfig.webSocketConstructor = socketTransport(join(places.postgres, SOCKET_FILE)) as never;
	neonConfig.poolQueryViaFetch = false;
	neonConfig.pipelineConnect = false;
	const pool = new Pool({ host: 'localhost', user: SUPERUSER, password: DATABASE_PASSWORD, database: 'postgres' });
	pool.on('error', () => {});
	return drizzle(pool, { schema });
}

export type WorldDatabase = ReturnType<typeof openWorldDatabase>;

function controlServer(places: WorldPlaces, ...args: string[]): boolean {
	try {
		execFileSync(join(serverPrograms(), 'pg_ctl'), ['-D', places.postgresData, ...args], {
			...serverAccount(),
			cwd: places.postgres,
			stdio: 'ignore',
		});
		return true;
	} catch {
		return false;
	}
}

const hasServerProcess = (places: WorldPlaces) => existsSync(places.postgresData) && controlServer(places, 'status');

export const databaseRuns = (places: WorldPlaces) =>
	new Promise<boolean>((resolve) => {
		const connection = net.connect(join(places.postgres, SOCKET_FILE));
		connection.once('error', () => resolve(false));
		connection.once('connect', () => {
			connection.destroy();
			resolve(true);
		});
	});

export function endDatabase(places: WorldPlaces): void {
	if (hasServerProcess(places)) controlServer(places, '-m', 'immediate', '-w', 'stop');
}

async function runServer(places: WorldPlaces): Promise<void> {
	// A killed server counts as running for some seconds, until the machine has cleared its process.
	const deadline = performance.now() + KILLED_SERVER_MS;
	while (hasServerProcess(places) && performance.now() < deadline) await setTimeout(POLL_MS);
	const log = join(places.postgres, 'server.log');
	const options = `-k ${places.postgres} -c listen_addresses= -c timezone=UTC -c max_connections=200 -F`;
	if (!controlServer(places, '-l', log, '-o', options, '-w', 'start')) {
		throw new Error(`PostgreSQL did not start:\n${readFileSync(log, 'utf8').split('\n').slice(-20).join('\n')}`);
	}
}

/** Without pgvector an embedding is plain text: everything but the search by meaning works. */
const withoutVectors = (statements: string[]) =>
	statements
		.filter((statement) => !statement.includes('USING hnsw'))
		.map((statement) => statement.replace(/ vector\(\d+\)/g, ' text'));

/** Starts the database with the schema of this checkout. A changed schema begins with an empty database. */
export async function startDatabase(places: WorldPlaces): Promise<'kept' | 'empty'> {
	const statements = withoutVectors(await generateMigration(generateDrizzleJson({}), generateDrizzleJson(schema)));
	const supplements = readFileSync(SUPPLEMENTS, 'utf8');
	const wanted = createHash('sha256').update(statements.join('\n')).update(supplements).digest('hex');
	const isLoaded = existsSync(places.loadedSchema) && readFileSync(places.loadedSchema, 'utf8') === wanted;
	if (isLoaded) {
		if (!(await databaseRuns(places))) await runServer(places);
		return 'kept';
	}

	endDatabase(places);
	rmSync(places.loadedSchema, { force: true });
	rmSync(places.postgres, { recursive: true, force: true });
	mkdirSync(places.postgres, { recursive: true });
	const account = serverAccount();
	if (account) chownSync(places.postgres, account.uid, account.gid);
	const passwordFile = join(places.postgres, 'password');
	writeFileSync(passwordFile, DATABASE_PASSWORD);
	// The driver sends the password before it is asked for one, which only this method accepts.
	createCluster(places.postgresData, ['-A', 'password', `--pwfile=${passwordFile}`]);
	await runServer(places);

	const database = openWorldDatabase(places);
	const connection = await database.$client.connect();
	const namespaces = statements.flatMap((statement) => /^CREATE SCHEMA "(\w+)"/.exec(statement)?.[1] ?? []);
	const searchPath = ['public', ...namespaces].join(', ');
	await connection.query(`ALTER DATABASE postgres SET search_path TO ${searchPath}`);
	await connection.query(`SET search_path TO ${searchPath}`);
	for (const statement of statements) await connection.query(statement);
	await connection.query(supplements);
	connection.release();
	await database.$client.end();
	writeFileSync(places.loadedSchema, wanted);
	return 'empty';
}
