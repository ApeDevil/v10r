import http from 'node:http';
import type { AddressInfo } from 'node:net';

export type OutageMode = 'none' | 'reset' | 'silent' | 'stalled-body' | 'overloaded';

export interface OutageServer {
	origin: string;
	arrivals: string[];
	nextArrival(): Promise<void>;
	fail(mode: OutageMode): void;
	recover(): void;
	close(): Promise<void>;
}

type HealthyAnswer = (request: http.IncomingMessage, response: http.ServerResponse) => void;

export async function startOutageServer(answer: HealthyAnswer): Promise<OutageServer> {
	let mode: OutageMode = 'none';
	const arrivals: string[] = [];
	let arrivalWaiters: Array<() => void> = [];
	const server = http.createServer((request, response) => {
		arrivals.push(`${request.method} ${request.url?.split('?')[0]}`);
		for (const arrived of arrivalWaiters) arrived();
		arrivalWaiters = [];
		request.resume();
		switch (mode) {
			case 'reset':
				request.socket.destroy();
				return;
			case 'silent':
				return;
			case 'stalled-body':
				response.writeHead(200, { 'content-type': 'application/json', 'content-length': '1000' });
				response.write('{');
				return;
			case 'overloaded':
				response.writeHead(503, { 'content-type': 'text/plain' }).end('overloaded');
				return;
			case 'none':
				request.on('end', () => answer(request, response));
		}
	});
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

	return {
		origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
		arrivals,
		nextArrival: () => new Promise((resolve) => arrivalWaiters.push(resolve)),
		fail(next) {
			mode = next;
		},
		recover() {
			mode = 'none';
		},
		async close() {
			server.closeAllConnections();
			await new Promise<void>((resolve) => server.close(() => resolve()));
		},
	};
}
