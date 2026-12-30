/** Answers what the hosted services answer over HTTP, from the PostgreSQL and Redis on this machine. */
import { createServer } from 'node:http';
import { join } from 'node:path';
import { neonConfig, Pool, type PoolClient } from '@neondatabase/serverless';
import { SOCKET_FILE, SUPERUSER, socketTransport } from '../../src/lib/server/test/postgres-server.ts';
import { answerRedis } from '../cost/infrastructure-footprint/redis-process.ts';
import { BRIDGE_ORIGIN, BRIDGE_PORT, DATABASE_PASSWORD } from './world-places.ts';

interface Statement {
	query: string;
	params: unknown[];
}

const [postgresFolder, redisSocket] = process.argv.slice(2);
neonConfig.webSocketConstructor = socketTransport(join(postgresFolder, SOCKET_FILE)) as never;
neonConfig.pipelineConnect = false;
const pool = new Pool({
	host: 'localhost',
	user: SUPERUSER,
	password: DATABASE_PASSWORD,
	database: 'postgres',
	max: 40,
});
pool.on('error', () => {});

const asWritten = { getTypeParser: () => (value: string) => value };

async function run(connection: Pick<PoolClient, 'query'>, { query, params }: Statement) {
	const { command, rowCount, rows, fields } = await connection.query({
		text: query,
		values: params,
		rowMode: 'array',
		types: asWritten as never,
	});
	return { command, rowCount, rows, fields };
}

async function runTogether(statements: Statement[]) {
	const connection = await pool.connect();
	try {
		await connection.query('BEGIN');
		const results = [];
		for (const statement of statements) results.push(await run(connection, statement));
		await connection.query('COMMIT');
		return { results };
	} catch (cause) {
		await connection.query('ROLLBACK');
		throw cause;
	} finally {
		connection.release();
	}
}

async function answerSql(request: Request): Promise<Response> {
	const asked = (await request.json()) as Statement | { queries: Statement[] };
	try {
		return Response.json('queries' in asked ? await runTogether(asked.queries) : await run(pool, asked));
	} catch (cause) {
		const { message, ...details } = cause as Error;
		return Response.json({ message, ...details }, { status: 400 });
	}
}

async function answer(request: Request): Promise<Response> {
	const { pathname } = new URL(request.url);
	if (pathname === '/ready') {
		await pool.query('SELECT 1');
		await answerRedis(redisSocket, new Request(BRIDGE_ORIGIN, { method: 'POST', body: '["PING"]' }));
		return new Response(postgresFolder);
	}
	return pathname === '/sql' ? answerSql(request) : answerRedis(redisSocket, request);
}

createServer(async (incoming, outgoing) => {
	const chunks: Buffer[] = [];
	for await (const chunk of incoming) chunks.push(chunk as Buffer);
	const headers = new Headers(
		Object.entries(incoming.headers).flatMap(([name, value]) => (value ? [[name, String(value)]] : [])),
	);
	const body = chunks.length > 0 ? Buffer.concat(chunks) : undefined;
	try {
		const response = await answer(
			new Request(`${BRIDGE_ORIGIN}${incoming.url}`, { method: incoming.method, headers, body }),
		);
		outgoing.writeHead(response.status, { 'content-type': 'application/json' }).end(await response.text());
	} catch (cause) {
		outgoing.writeHead(503).end(String(cause));
	}
}).listen(BRIDGE_PORT, '127.0.0.1');
