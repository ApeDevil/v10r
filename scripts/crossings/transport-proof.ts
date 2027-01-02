import type { X509Certificate } from 'node:crypto';
import { connect as connectTcp, isIP, type Socket } from 'node:net';
import { connect as connectTls, createSecureContext, type TLSSocket } from 'node:tls';

export const HYBRID_GROUP = 'X25519MLKEM768';
export const POSTGRES_TLS_REQUEST = Buffer.from([0, 0, 0, 8, 0x04, 0xd2, 0x16, 0x2f]);

const ATTEMPT_LIMIT_MS = 10_000;

const REFUSED_BY_SERVER = /_ALERT_(HANDSHAKE_FAILURE|PROTOCOL_VERSION|INSUFFICIENT_SECURITY)$/;

export type TlsStart = 'immediate' | 'postgres';

export interface TlsEndpoint {
	host: string;
	port: number;
	tlsStart: TlsStart;
}

export interface OrdinaryConnection {
	tlsVersion: string;
	certificateKey: string;
	certificateIssuer: string;
}

export type TransportMeasurement =
	| { result: 'hybrid'; ordinary?: OrdinaryConnection }
	| { result: 'classical only'; ordinary: OrdinaryConnection }
	| { result: 'not reachable'; reason: string };

export interface MeasurementOptions {
	trustedRoots?: string[];
	attemptLimitMs?: number;
}

type Attempt = { connected: OrdinaryConnection } | { failure: string };

export function hybridOfferObstacle(): string | undefined {
	if (process.versions.bun) return 'Bun cannot offer a single key exchange group; run this with Node';
	try {
		createSecureContext({ ecdhCurve: HYBRID_GROUP });
		return undefined;
	} catch {
		return `Node ${process.versions.node} with OpenSSL ${process.versions.openssl} does not know ${HYBRID_GROUP}; Node 22.20 or newer does`;
	}
}

export async function measureTransport(
	endpoint: TlsEndpoint,
	options: MeasurementOptions = {},
): Promise<TransportMeasurement> {
	const hybridOnly = await attempt(endpoint, options, { ecdhCurve: HYBRID_GROUP, minVersion: 'TLSv1.3' });
	const ordinary = await attempt(endpoint, options, {});

	if ('connected' in hybridOnly)
		return { result: 'hybrid', ...('connected' in ordinary && { ordinary: ordinary.connected }) };
	if ('failure' in ordinary) return { result: 'not reachable', reason: ordinary.failure };
	if (REFUSED_BY_SERVER.test(hybridOnly.failure)) return { result: 'classical only', ordinary: ordinary.connected };
	return {
		result: 'not reachable',
		reason: `the hybrid offer got no clear answer: ${hybridOnly.failure}`,
	};
}

async function attempt(
	endpoint: TlsEndpoint,
	{ trustedRoots, attemptLimitMs = ATTEMPT_LIMIT_MS }: MeasurementOptions,
	offer: { ecdhCurve?: string; minVersion?: 'TLSv1.3' },
): Promise<Attempt> {
	const transport = connectTcp({ host: endpoint.host, port: endpoint.port });
	let encrypted: TLSSocket | undefined;
	let timer: NodeJS.Timeout | undefined;
	const timeLimit = new Promise<never>((_, reject) => {
		timer = setTimeout(() => reject(new AttemptFailure('ETIMEDOUT')), attemptLimitMs);
	});
	const handshake = async (): Promise<Attempt> => {
		await settled(transport, 'connect');
		if (endpoint.tlsStart === 'postgres') await requestPostgresTls(transport);
		encrypted = connectTls({
			socket: transport,
			...(isIP(endpoint.host) ? { host: endpoint.host } : { servername: endpoint.host }),
			...(trustedRoots && { ca: trustedRoots }),
			...offer,
		});
		await settled(encrypted, 'secureConnect');
		return { connected: describeConnection(encrypted) };
	};
	try {
		return await Promise.race([handshake(), timeLimit]);
	} catch (error) {
		return { failure: failureCode(error) };
	} finally {
		clearTimeout(timer);
		encrypted?.on('error', ignoreAfterMeasuring).destroy();
		transport.on('error', ignoreAfterMeasuring).destroy();
	}
}

class AttemptFailure extends Error {
	readonly code: string;

	constructor(code: string) {
		super(code);
		this.code = code;
	}
}

function ignoreAfterMeasuring(): void {}

function failureCode(error: unknown): string {
	const code = error instanceof Error && 'code' in error ? error.code : undefined;
	return typeof code === 'string' ? code : 'unknown failure';
}

function settled(socket: Socket, event: 'connect' | 'secureConnect' | 'data'): Promise<unknown> {
	return new Promise((resolve, reject) => {
		socket.once(event, resolve);
		socket.once('error', reject);
		socket.once('close', () => reject(new AttemptFailure('ECONNRESET')));
	});
}

async function requestPostgresTls(transport: Socket): Promise<void> {
	const answer = settled(transport, 'data');
	transport.write(POSTGRES_TLS_REQUEST);
	const bytes = (await answer) as Buffer;
	transport.pause();
	if (bytes.toString('latin1') === 'N') throw new AttemptFailure('the Postgres server refuses TLS');
	if (bytes.toString('latin1') !== 'S') throw new AttemptFailure('the answer is not from a Postgres server');
}

function describeConnection(socket: TLSSocket): OrdinaryConnection {
	const certificate = socket.getPeerX509Certificate();
	return {
		tlsVersion: socket.getProtocol() ?? 'unknown',
		certificateKey: certificate ? describeKey(certificate) : 'unknown',
		certificateIssuer: certificate ? issuerOrganization(certificate) : 'unknown',
	};
}

function describeKey({ publicKey }: X509Certificate): string {
	const { namedCurve, modulusLength } = publicKey.asymmetricKeyDetails ?? {};
	return [publicKey.asymmetricKeyType, namedCurve ?? modulusLength].filter(Boolean).join(' ');
}

function issuerOrganization(certificate: X509Certificate): string {
	return [certificate.toLegacyObject().issuer?.O].flat().filter(Boolean).join(', ') || 'unknown';
}
