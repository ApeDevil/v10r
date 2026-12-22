import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createSecureServer, type Http2SecureServer, type ServerHttp2Session } from 'node:http2';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import type { WorldBuild, WorldFile } from './fixture-world.ts';

export interface ServedTally {
	requests: number;
	notModified: number;
	bodyBytes: number;
	paths: string[];
}

export interface FixtureServer {
	origin: string;
	spkiHash: string;
	serve(world: WorldBuild): void;
	resetTally(): void;
	tally(): ServedTally;
	close(): Promise<void>;
}

interface Certificate {
	key: string;
	cert: string;
	spkiHash: string;
}

function selfSignedCertificate(): Certificate {
	const folder = mkdtempSync(join(tmpdir(), 'afs-break-even-cert-'));
	try {
		const keyPath = join(folder, 'key.pem');
		const certPath = join(folder, 'cert.pem');
		execFileSync(
			'openssl',
			[
				'req',
				'-x509',
				'-newkey',
				'ec',
				'-pkeyopt',
				'ec_paramgen_curve:prime256v1',
				'-nodes',
				'-days',
				'2',
				'-subj',
				'/CN=localhost',
				'-addext',
				'subjectAltName=DNS:localhost,IP:127.0.0.1',
				'-keyout',
				keyPath,
				'-out',
				certPath,
			],
			{ stdio: 'ignore' },
		);
		const publicKey = execFileSync('openssl', ['x509', '-in', certPath, '-pubkey', '-noout']);
		const der = execFileSync('openssl', ['pkey', '-pubin', '-outform', 'der'], { input: publicKey });
		const spkiHash = execFileSync('openssl', ['dgst', '-sha256', '-binary'], { input: der }).toString('base64');
		return { key: readFileSync(keyPath, 'utf8'), cert: readFileSync(certPath, 'utf8'), spkiHash };
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
}

export async function startFixtureServer(): Promise<FixtureServer> {
	const certificate = selfSignedCertificate();
	let world: WorldBuild | null = null;
	const compressed = new WeakMap<WorldFile, Buffer>();
	let tally: ServedTally = { requests: 0, notModified: 0, bodyBytes: 0, paths: [] };
	const server: Http2SecureServer = createSecureServer({
		key: certificate.key,
		cert: certificate.cert,
		allowHTTP1: true,
	});
	const openSessions = new Set<ServerHttp2Session>();
	server.on('session', (session) => {
		openSessions.add(session);
		session.on('close', () => openSessions.delete(session));
	});
	server.on('stream', (stream, headers) => {
		const path = String(headers[':path'] ?? '/').split('?')[0];
		const file = world?.files.get(path);
		tally.requests += 1;
		tally.paths.push(path);
		if (!file) {
			stream.respond({ ':status': 404 });
			stream.end();
			return;
		}
		let body = compressed.get(file);
		if (!body) {
			body = gzipSync(file.body, { level: 6 });
			compressed.set(file, body);
		}
		const etag = `"${createHash('sha256').update(file.body).digest('base64url').slice(0, 16)}"`;
		if (!file.immutable && headers['if-none-match'] === etag) {
			tally.notModified += 1;
			stream.respond({ ':status': 304, etag });
			stream.end();
			return;
		}
		tally.bodyBytes += body.length;
		stream.respond({
			':status': 200,
			'content-type': file.contentType,
			'content-encoding': 'gzip',
			'cache-control': file.immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
			etag,
		});
		stream.end(body);
	});
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	const { port } = server.address() as AddressInfo;
	return {
		origin: `https://localhost:${port}`,
		spkiHash: certificate.spkiHash,
		serve(next) {
			world = next;
		},
		resetTally() {
			tally = { requests: 0, notModified: 0, bodyBytes: 0, paths: [] };
		},
		tally: () => tally,
		close: () =>
			new Promise<void>((resolve) => {
				server.close(() => resolve());
				for (const session of openSessions) session.destroy();
			}),
	};
}
