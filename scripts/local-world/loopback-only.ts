/** Preloaded into every process of the site: the database is the local one, and no connection leaves the machine. */
import net from 'node:net';
import { join } from 'node:path';
import { SOCKET_FILE, socketTransport } from '../../src/lib/server/test/postgres-server.ts';
import { isLoopback } from './outside-addresses.ts';
import { BRIDGE_ORIGIN, TRANSCRIBER_ORIGIN } from './world-places.ts';

interface Destination {
	host?: string;
	path?: string;
}

const connect = net.Socket.prototype.connect as (...given: unknown[]) => net.Socket;

function destinationOf(given: unknown[]): Destination {
	const [first, second] = Array.isArray(given[0]) ? given[0] : given;
	if (typeof first === 'object' && first !== null) return first as Destination;
	if (typeof first === 'string' && !/^\d+$/.test(first)) return { path: first };
	return { host: typeof second === 'string' ? second : undefined };
}

net.Socket.prototype.connect = function onlyToThisMachine(this: net.Socket, ...given: unknown[]) {
	const { host, path } = destinationOf(given);
	if (!path && host && !isLoopback(host)) throw new Error(`The local world does not connect to ${host}`);
	return connect.apply(this, given);
} as typeof connect;

const DATABASE_OVER_HTTP = 'https://localhost/sql';
const DATABASE_OVER_SOCKET = 'wss://localhost/v2';
const WORKERS_AI = 'https://api.cloudflare.com/client/v4/accounts/';

function onThisMachine(input: string | URL | Request): string | URL | Request {
	if (input === DATABASE_OVER_HTTP) return `${BRIDGE_ORIGIN}/sql`;
	if (typeof input === 'string' && input.startsWith(WORKERS_AI))
		return `${TRANSCRIBER_ORIGIN}${new URL(input).pathname}`;
	return input;
}

const fetchFromNetwork = globalThis.fetch;
globalThis.fetch = (input, init) => fetchFromNetwork(onThisMachine(input), init);

const PostgresSocket = socketTransport(join(process.env.V10R_LOCAL_WORLD_POSTGRES as string, SOCKET_FILE));
globalThis.WebSocket = class extends PostgresSocket {
	constructor(address: string) {
		if (!address.startsWith(DATABASE_OVER_SOCKET)) throw new Error(`The local world does not connect to ${address}`);
		super();
	}
} as never;
