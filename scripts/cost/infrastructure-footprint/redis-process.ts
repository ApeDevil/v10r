import { type ChildProcess, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { createConnection } from 'node:net';

type Reply = string | number | null | Error | Reply[];

export async function startRedis(directory: string): Promise<{ socket: string; process: ChildProcess }> {
	const socket = `${directory}/redis.sock`;
	const server = spawn('redis-server', ['--port', '0', '--unixsocket', socket, '--save', '', '--appendonly', 'no'], {
		cwd: directory,
		stdio: 'ignore',
	});
	let failure: Error | null = null;
	server.once('error', () => {
		failure = new Error('redis-server is not on the PATH: install it to run the full-service configuration');
	});
	for (let waited = 0; !existsSync(socket); waited += 20) {
		if (failure) throw failure;
		if (server.exitCode !== null || waited > 5_000) throw new Error('redis-server did not start');
		await new Promise((resolve) => setTimeout(resolve, 20));
	}
	return { socket, process: server };
}

function readReply(buffer: Buffer, start: number): { reply: Reply; next: number } | null {
	const lineEnd = buffer.indexOf('\r\n', start);
	if (lineEnd === -1) return null;
	const line = buffer.toString('utf8', start + 1, lineEnd);
	let next = lineEnd + 2;
	switch (String.fromCharCode(buffer[start])) {
		case '+':
			return { reply: line, next };
		case '-':
			return { reply: new Error(line), next };
		case ':':
			return { reply: Number(line), next };
		case '$': {
			const length = Number(line);
			if (length === -1) return { reply: null, next };
			if (buffer.length < next + length + 2) return null;
			return { reply: buffer.toString('utf8', next, next + length), next: next + length + 2 };
		}
		case '*': {
			if (line === '-1') return { reply: null, next };
			const items: Reply[] = [];
			for (let index = 0; index < Number(line); index++) {
				const item = readReply(buffer, next);
				if (!item) return null;
				items.push(item.reply);
				next = item.next;
			}
			return { reply: items, next };
		}
		default:
			throw new Error(`unreadable Redis reply: ${line}`);
	}
}

async function sendCommands(socket: string, commands: readonly unknown[][]): Promise<Reply[]> {
	const connection = createConnection(socket);
	await once(connection, 'connect');
	for (const command of commands) {
		const parts = command.map((part) => (typeof part === 'object' ? JSON.stringify(part) : String(part)));
		const bulk = parts.map((part) => `$${Buffer.byteLength(part)}\r\n${part}\r\n`).join('');
		connection.write(`*${parts.length}\r\n${bulk}`);
	}
	const replies: Reply[] = [];
	let buffer: Buffer = Buffer.alloc(0);
	let read = 0;
	for await (const chunk of connection) {
		buffer = Buffer.concat([buffer, chunk as Buffer]);
		while (read < buffer.length) {
			const parsed = readReply(buffer, read);
			if (!parsed) break;
			replies.push(parsed.reply);
			read = parsed.next;
		}
		if (replies.length === commands.length) break;
	}
	connection.destroy();
	return replies;
}

const encoded = (reply: Reply): unknown => {
	if (typeof reply === 'string' && reply !== 'OK') return Buffer.from(reply).toString('base64');
	return Array.isArray(reply) ? reply.map(encoded) : reply;
};

/** Answers Upstash's REST protocol from a Redis process on this machine. */
export async function answerRedis(socket: string, request: Request): Promise<Response> {
	const body = (await request.json()) as unknown[];
	const base64 = request.headers.get('upstash-encoding') === 'base64';
	const entry = (reply: Reply) =>
		reply instanceof Error ? { error: reply.message } : { result: base64 ? encoded(reply) : reply };
	const path = new URL(request.url).pathname;
	if (path.endsWith('/pipeline')) return Response.json((await sendCommands(socket, body as unknown[][])).map(entry));
	if (path.endsWith('/multi-exec')) {
		const replies = await sendCommands(socket, [['MULTI'], ...(body as unknown[][]), ['EXEC']]);
		const executed = replies.at(-1) as Reply;
		return executed instanceof Error
			? Response.json({ error: executed.message }, { status: 400 })
			: Response.json((executed as Reply[]).map(entry));
	}
	const [reply] = await sendCommands(socket, [body]);
	return Response.json(entry(reply), { status: reply instanceof Error ? 400 : 200 });
}
