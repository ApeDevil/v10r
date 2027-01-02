import { type AddressInfo, createServer, type Server, type Socket } from 'node:net';
import { createServer as createTlsServer, TLSSocket, type TlsOptions } from 'node:tls';
import { afterEach, describe, expect, it } from 'vitest';
import { createLocalCertificate } from './local-certificate.ts';
import { HYBRID_GROUP, hybridOfferObstacle, measureTransport, POSTGRES_TLS_REQUEST } from './transport-proof.ts';

const certificate = createLocalCertificate('Local Test');
const trusted = { trustedRoots: [certificate.cert], attemptLimitMs: 2_000 };
const HYBRID: TlsOptions = { ...certificate, ecdhCurve: `${HYBRID_GROUP}:X25519` };
const CLASSICAL: TlsOptions = { ...certificate, ecdhCurve: 'X25519' };
const ORDINARY = { tlsVersion: 'TLSv1.3', certificateKey: 'ec prime256v1', certificateIssuer: 'Local Test' };

const running: { server: Server; sockets: Set<Socket> }[] = [];

async function listen(server: Server): Promise<number> {
	const sockets = new Set<Socket>();
	server.on('connection', (socket: Socket) => {
		sockets.add(socket);
		socket.on('error', () => {});
	});
	server.on('tlsClientError', () => {});
	running.push({ server, sockets });
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	return (server.address() as AddressInfo).port;
}

const https = (port: number) => ({ host: 'localhost', port, tlsStart: 'immediate' as const });
const postgres = (port: number) => ({ host: 'localhost', port, tlsStart: 'postgres' as const });

function postgresServer(answer: string, tls: TlsOptions, received: Buffer[] = []): Server {
	return createServer((socket) => {
		socket.once('data', (request) => {
			received.push(request);
			socket.pause();
			socket.write(answer);
			if (answer === 'S') new TLSSocket(socket, { ...tls, isServer: true }).on('error', () => {});
		});
	});
}

function refuseFirstConnection(onFirst: (socket: Socket) => void, tls: TlsOptions): Server {
	let connections = 0;
	return createServer((socket) => {
		connections += 1;
		if (connections === 1) onFirst(socket);
		else new TLSSocket(socket, { ...tls, isServer: true }).on('error', () => {});
	});
}

afterEach(async () => {
	for (const { server, sockets } of running.splice(0)) {
		for (const socket of sockets) socket.destroy();
		await new Promise((resolve) => server.close(resolve));
	}
});

describe('measuring the key exchange of a host', () => {
	it('runs on a Node that can offer the hybrid group', () => {
		expect(hybridOfferObstacle()).toBeUndefined();
	});

	it('reports hybrid for a host that accepts the hybrid group alone', async () => {
		const port = await listen(createTlsServer(HYBRID));
		expect(await measureTransport(https(port), trusted)).toEqual({ result: 'hybrid', ordinary: ORDINARY });
	});

	it('reports classical only for a host that refuses the hybrid group and accepts an ordinary connection', async () => {
		const port = await listen(createTlsServer(CLASSICAL));
		expect(await measureTransport(https(port), trusted)).toEqual({ result: 'classical only', ordinary: ORDINARY });
	});

	it('reports classical only, with its version, for a host that stops at TLS 1.2', async () => {
		const port = await listen(createTlsServer({ ...CLASSICAL, maxVersion: 'TLSv1.2' }));
		expect(await measureTransport(https(port), trusted)).toEqual({
			result: 'classical only',
			ordinary: { ...ORDINARY, tlsVersion: 'TLSv1.2' },
		});
	});

	it('reports not reachable when nothing listens', async () => {
		const closed = createServer();
		const port = await listen(closed);
		await new Promise((resolve) => closed.close(resolve));
		running.pop();
		expect(await measureTransport(https(port), trusted)).toEqual({ result: 'not reachable', reason: 'ECONNREFUSED' });
	});

	it('reports not reachable when the host accepts and never answers', async () => {
		const port = await listen(createServer());
		expect(await measureTransport(https(port), { ...trusted, attemptLimitMs: 200 })).toEqual({
			result: 'not reachable',
			reason: 'ETIMEDOUT',
		});
	});

	it.each([
		['is cut off', (socket: Socket) => socket.destroy(), 'ECONNRESET'],
		['gets no answer', () => {}, 'ETIMEDOUT'],
	])('never reports classical only when the hybrid offer %s and the ordinary one succeeds', async (_, onFirst, code) => {
		const port = await listen(refuseFirstConnection(onFirst, CLASSICAL));
		expect(await measureTransport(https(port), { ...trusted, attemptLimitMs: 500 })).toEqual({
			result: 'not reachable',
			reason: `the hybrid offer got no clear answer: ${code}`,
		});
	});

	it('reports not reachable when the certificate is not trusted, as behind an intercepting proxy', async () => {
		const port = await listen(createTlsServer(HYBRID));
		expect(await measureTransport(https(port), { attemptLimitMs: 2_000 })).toEqual({
			result: 'not reachable',
			reason: 'DEPTH_ZERO_SELF_SIGNED_CERT',
		});
	});
});

describe("measuring through Postgres's own start of TLS", () => {
	it('reports hybrid and sends nothing before TLS but the request to start it', async () => {
		const received: Buffer[] = [];
		const port = await listen(postgresServer('S', HYBRID, received));
		expect(await measureTransport(postgres(port), trusted)).toEqual({ result: 'hybrid', ordinary: ORDINARY });
		expect(received).toEqual([POSTGRES_TLS_REQUEST, POSTGRES_TLS_REQUEST]);
	});

	it('reports classical only', async () => {
		const port = await listen(postgresServer('S', CLASSICAL));
		expect(await measureTransport(postgres(port), trusted)).toEqual({ result: 'classical only', ordinary: ORDINARY });
	});

	it.each([
		['N', 'the Postgres server refuses TLS'],
		['HTTP/1.1 400', 'the answer is not from a Postgres server'],
		['Sextra', 'the answer is not from a Postgres server'],
	])('reports not reachable when the answer is %s', async (answer, reason) => {
		const port = await listen(postgresServer(answer, CLASSICAL));
		expect(await measureTransport(postgres(port), trusted)).toEqual({ result: 'not reachable', reason });
	});
});
