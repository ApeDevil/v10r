import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { resolve } from 'node:path';

export const appFolder = resolve(process.argv[2] ?? '.');
export const pause = (ms) => new Promise((done) => setTimeout(done, ms));

export async function until(holds, message, ms = 5000) {
	const end = Date.now() + ms;
	while (Date.now() < end) {
		if (await holds()) return;
		await pause(50);
	}
	throw new Error(message);
}

export async function listen(handler, port = 0) {
	const server = createServer(handler).listen(port, '127.0.0.1');
	await once(server, 'listening');
	return {
		port: server.address().port,
		close: () => {
			server.closeAllConnections();
			return new Promise((done) => server.close(done));
		},
	};
}

export async function startApp({ folder = appFolder, env = {}, port } = {}) {
	const reserved = port ? null : await listen(() => {});
	const at = port ?? reserved.port;
	await reserved?.close();
	const origin = `http://localhost:${at}`;
	const child = spawn('node', ['build'], {
		cwd: folder,
		env: { ...process.env, ...env, PORT: String(at), ORIGIN: origin },
		stdio: 'ignore',
	});
	await until(
		() =>
			fetch(origin).then(
				() => true,
				() => false,
			),
		'the app did not start',
		10000,
	);
	return {
		origin,
		port: at,
		stop: async () => {
			if (child.exitCode !== null || child.signalCode !== null) return;
			child.kill('SIGKILL');
			await once(child, 'exit');
		},
	};
}
