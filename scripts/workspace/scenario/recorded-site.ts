import { type ChildProcess, spawn } from 'node:child_process';
import { connect, createServer, type Server, type Socket } from 'node:net';

const REQUEST_LINE = /^(GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS) (\S+) HTTP\/1\.1\r$/gm;

export interface ReceivedRequest {
	method: string;
	path: string;
}

/** The production build behind a port that writes down every byte a browser sends to it, and that can disappear. */
export async function openRecordedSite(port: number) {
	const behind = port + 1;
	const build: ChildProcess = spawn(
		'node',
		[
			'--experimental-strip-types',
			'--no-warnings',
			'scripts/perf/serve-build-output.ts',
			'--port',
			String(behind),
			'--conditional',
		],
		{ stdio: 'ignore', env: { ...process.env, VERCEL: '1', VERCEL_ENV: 'production' } },
	);
	const sent: Buffer[] = [];
	const open = new Set<Socket>();
	let door: Server;

	async function comeBack() {
		door = createServer((visitor) => {
			const onward = connect(behind, 'localhost');
			open.add(visitor);
			visitor.on('data', (bytes) => sent.push(bytes));
			visitor.pipe(onward).pipe(visitor);
			const end = () => {
				open.delete(visitor);
				visitor.destroy();
				onward.destroy();
			};
			for (const socket of [visitor, onward]) socket.on('error', end).on('close', end);
		});
		await new Promise<void>((ready) => door.listen(port, 'localhost', ready));
	}
	await comeBack();

	const everything = () => Buffer.concat(sent);
	return {
		origin: `http://localhost:${port}`,
		everything,
		requests: (from = 0): ReceivedRequest[] =>
			[...everything().subarray(from).toString('latin1').matchAll(REQUEST_LINE)].map(([, method, path]) => ({
				method,
				path,
			})),
		position: () => everything().length,
		disappear() {
			door.close();
			for (const visitor of open) visitor.destroy();
		},
		comeBack,
		close() {
			door.close();
			for (const visitor of open) visitor.destroy();
			build.kill();
		},
	};
}
