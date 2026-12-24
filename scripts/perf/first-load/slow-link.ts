import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { createSecureServer, type Http2ServerRequest, type Http2ServerResponse } from 'node:http2';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export interface Reply {
	status: number;
	type: string;
	body: Buffer;
	compressed: boolean;
}

/** `honours`: urgent responses first, as RFC 9218 describes. `ignores`: every response shares the link evenly. */
export type EdgePriorities = 'honours' | 'ignores';

export const SLOW_4G = { bytesPerSecond: 1_600_000 / 8, roundTripMs: 150 };
const HANDSHAKE_ROUND_TRIPS = 2;
const FRAME_BYTES = 1400;
const TICK_MS = 4;
const DEFAULT_URGENCY = 3;

export function urgencyOf(priorityHeader: string | undefined): number {
	const stated = priorityHeader?.match(/(?:^|[,\s])u=([0-7])/)?.[1];
	return stated === undefined ? DEFAULT_URGENCY : Number(stated);
}

interface Sending {
	urgency: number;
	rest: Buffer;
	response: Http2ServerResponse;
}

/** Which of the waiting responses gets the next frame; `turn` rotates among equals. */
export function nextToSend(urgencies: readonly number[], turn: number, priorities: EdgePriorities): number {
	const best = Math.min(...urgencies);
	const candidates = urgencies.flatMap((urgency, at) => (priorities === 'ignores' || urgency === best ? [at] : []));
	return candidates[turn % candidates.length];
}

export function selfSignedCertificate() {
	const directory = mkdtempSync(join(tmpdir(), 'first-load-'));
	const [key, cert] = [join(directory, 'key.pem'), join(directory, 'cert.pem')];
	const subject = ['-subj', '/CN=localhost', '-days', '1'];
	execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', ...subject, '-keyout', key, '-out', cert], {
		stdio: 'ignore',
	});
	return { key: readFileSync(key), cert: readFileSync(cert) };
}

/**
 * An HTTP/2 server behind one slow link. The delay and the rate are applied here and not by the
 * browser's own throttling, which hands every response the same share and so hides what an edge that
 * honours priorities would do.
 */
export async function slowLinkServer(
	answer: (path: string) => Promise<Reply>,
	priorities: EdgePriorities,
	certificate: ReturnType<typeof selfSignedCertificate>,
) {
	const waiting: Sending[] = [];
	const urgencies = new Map<string, number>();
	let connected = false;
	let turn = 0;
	let last = performance.now();
	let credit = 0;
	const timer = setInterval(() => {
		const now = performance.now();
		const earned = ((now - last) / 1000) * SLOW_4G.bytesPerSecond;
		last = now;
		credit = waiting.length === 0 ? 0 : credit + earned;
		while (credit > 0 && waiting.length > 0) {
			const at = nextToSend(
				waiting.map((sending) => sending.urgency),
				turn++,
				priorities,
			);
			const sending = waiting[at];
			const frame = sending.rest.subarray(0, FRAME_BYTES);
			sending.rest = sending.rest.subarray(FRAME_BYTES);
			credit -= frame.byteLength;
			if (sending.rest.byteLength > 0) {
				sending.response.write(frame);
				continue;
			}
			sending.response.end(frame);
			waiting.splice(at, 1);
		}
	}, TICK_MS);
	const server = createSecureServer(certificate, async (request: Http2ServerRequest, response: Http2ServerResponse) => {
		const roundTrips = connected ? 1 : 1 + HANDSHAKE_ROUND_TRIPS;
		connected = true;
		const urgency = urgencyOf(request.headers.priority as string | undefined);
		urgencies.set(request.url, urgency);
		const [reply] = await Promise.all([
			answer(request.url),
			new Promise((resolve) => setTimeout(resolve, roundTrips * SLOW_4G.roundTripMs)),
		]);
		if (response.stream.destroyed) return;
		response.writeHead(reply.status, {
			'content-type': reply.type,
			...(reply.compressed ? { 'content-encoding': 'gzip' } : {}),
			'cache-control': 'no-store',
		});
		waiting.push({ urgency, rest: reply.body, response });
	});
	await new Promise<void>((ready) => server.listen(0, () => ready()));
	return {
		url: `https://localhost:${(server.address() as AddressInfo).port}`,
		urgencies,
		reset: () => {
			connected = false;
			waiting.length = 0;
		},
		close: () => {
			clearInterval(timer);
			server.close();
		},
	};
}
