import { type ChildProcess, spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import http from 'node:http';
import net, { type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

type Command = readonly (string | number)[];
type Reply = string | number | null | Reply[] | { refused: string };

/** `lose-reply` applies the commands and drops the connection, so the caller cannot know they ran. */
export type RequestFate = 'answer' | 'refuse' | 'lose-reply' | 'silent';
export type FateOf = (commands: readonly Command[]) => RequestFate;

export interface LocalRedis {
	/** The Upstash REST address the application's own client is pointed at. */
	origin: string;
	requests: Command[][];
	decide(fate: FateOf): void;
	recover(): void;
	/** Straight to Redis, past the REST address and its faults. */
	command(...command: Command): Promise<Reply>;
	close(): Promise<void>;
}

function readReply(buffer: Buffer, at: number): { reply: Reply; next: number } | null {
	const lineEnd = buffer.indexOf('\r\n', at);
	if (lineEnd < 0) return null;
	const head = buffer.toString('utf8', at + 1, lineEnd);
	const next = lineEnd + 2;
	switch (String.fromCharCode(buffer[at])) {
		case '+':
			return { reply: head, next };
		case '-':
			return { reply: { refused: head }, next };
		case ':':
			return { reply: Number(head), next };
		case '$': {
			const length = Number(head);
			if (length < 0) return { reply: null, next };
			if (buffer.length < next + length + 2) return null;
			return { reply: buffer.toString('utf8', next, next + length), next: next + length + 2 };
		}
		default: {
			const items: Reply[] = [];
			let position = next;
			for (let i = 0; i < Number(head); i++) {
				const item = readReply(buffer, position);
				if (!item) return null;
				items.push(item.reply);
				position = item.next;
			}
			return { reply: items, next: position };
		}
	}
}

function encodeCommand(command: Command): string {
	const parts = command.map(String);
	return `*${parts.length}\r\n${parts.map((part) => `$${Buffer.byteLength(part)}\r\n${part}\r\n`).join('')}`;
}

async function connect(path: string) {
	const socket = await new Promise<net.Socket>((resolve, reject) => {
		const attempt = net.createConnection(path, () => resolve(attempt)).on('error', reject);
	});
	const waiting: Array<(reply: Reply) => void> = [];
	let received = Buffer.alloc(0);
	socket.on('data', (chunk) => {
		received = Buffer.concat([received, chunk]);
		let position = 0;
		for (let read = readReply(received, position); read; read = readReply(received, position)) {
			position = read.next;
			waiting.shift()?.(read.reply);
			if (position >= received.length) break;
		}
		received = received.subarray(position);
	});
	return {
		send: (command: Command) =>
			new Promise<Reply>((resolve) => {
				waiting.push(resolve);
				socket.write(encodeCommand(command));
			}),
		close: () => socket.destroy(),
	};
}

async function connectWhenReady(path: string) {
	for (let attempt = 0; attempt < 100; attempt++) {
		try {
			return await connect(path);
		} catch {
			await new Promise((resolve) => setTimeout(resolve, 50));
		}
	}
	throw new Error('local redis-server did not start');
}

function base64Strings(reply: Reply): unknown {
	if (typeof reply === 'string') return reply === 'OK' ? reply : Buffer.from(reply).toString('base64');
	return Array.isArray(reply) ? reply.map(base64Strings) : reply;
}

function restAnswer(reply: Reply): { result: unknown } | { error: string } {
	if (reply !== null && typeof reply === 'object' && 'refused' in reply) return { error: reply.refused };
	return { result: base64Strings(reply) };
}

/** A real Redis on this machine behind the REST shape Upstash speaks, with replies that can be made to fail. */
export async function startLocalRedis(): Promise<LocalRedis> {
	const folder = mkdtempSync(join(tmpdir(), 'v10r-redis-'));
	const socketPath = join(folder, 'redis.sock');
	const child: ChildProcess = spawn(
		'redis-server',
		['--port', '0', '--unixsocket', socketPath, '--save', '', '--appendonly', 'no', '--dir', folder],
		{ stdio: 'ignore' },
	).on('error', () => {});
	const stopRedis = () => {
		child.kill();
		rmSync(folder, { recursive: true, force: true });
	};
	const connection = await connectWhenReady(socketPath).catch((err) => {
		stopRedis();
		throw err;
	});
	const requests: Command[][] = [];
	let fateOf: FateOf = () => 'answer';

	const server = http.createServer((request, response) => {
		const chunks: Buffer[] = [];
		request.on('data', (chunk) => chunks.push(chunk));
		request.on('end', async () => {
			const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Command | Command[];
			const isBatch = Array.isArray(body[0]);
			const commands = (isBatch ? body : [body]) as Command[];
			requests.push(commands);
			const fate = fateOf(commands);
			if (fate === 'silent') return;
			if (fate === 'refuse') {
				response
					.writeHead(400, { 'content-type': 'application/json' })
					.end(JSON.stringify({ error: 'ERR max requests limit exceeded' }));
				return;
			}
			const answers = (await Promise.all(commands.map(connection.send))).map(restAnswer);
			if (fate === 'lose-reply') {
				request.socket.destroy();
				return;
			}
			response
				.writeHead(200, { 'content-type': 'application/json' })
				.end(JSON.stringify(isBatch ? answers : answers[0]));
		});
	});
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

	return {
		origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
		requests,
		decide(fate) {
			fateOf = fate;
		},
		recover() {
			fateOf = () => 'answer';
		},
		command: (...command) => connection.send(command),
		async close() {
			server.closeAllConnections();
			await new Promise<void>((resolve) => server.close(() => resolve()));
			connection.close();
			stopRedis();
		},
	};
}
