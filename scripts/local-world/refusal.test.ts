import { execFile, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { refuseOutsideAddresses } from './world-environment.ts';

const HERE = import.meta.dirname;
const OUTSIDE = 'postgres://owner:secret-word@db.example.com/v10r';

let folder: string;
beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), 'v10r-refusal-'));
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

describe('starting the local world', () => {
	it('refuses an outside database before it writes or starts anything, and does not print the address', () => {
		const { status, stderr, stdout } = spawnSync('bun', [join(HERE, 'start.ts')], {
			env: { PATH: process.env.PATH, HOME: folder, TMPDIR: folder, NEON_DATABASE_URL_PROD: OUTSIDE },
			encoding: 'utf8',
		});
		expect(status).toBe(1);
		expect(stderr).toContain('NEON_DATABASE_URL_PROD (the shell)');
		expect(stdout + stderr).not.toContain('secret-word');
		expect(readdirSync(folder).filter((name) => name.startsWith('v10r-local-world'))).toEqual([]);
	});

	it.each(['.env', '.env.local', '.env.production'])('refuses an outside address in %s', (file) => {
		writeFileSync(join(folder, '.env.placeholder'), 'BETTER_AUTH_URL="http://localhost:5173"');
		expect(() => refuseOutsideAddresses(folder, {})).not.toThrow();
		writeFileSync(join(folder, file), `UPSTASH_REDIS_REST_URL="https://cat.upstash.io"`);
		expect(() => refuseOutsideAddresses(folder, {})).toThrow(`UPSTASH_REDIS_REST_URL (${file})`);
	});
});

describe('the running site', () => {
	const inSite = async (script: string) => {
		const { stdout } = await promisify(execFile)(
			'node',
			['--import', join(HERE, 'loopback-only.ts'), '--input-type=module', '-e', script],
			{ env: { PATH: process.env.PATH, V10R_LOCAL_WORLD_POSTGRES: folder } },
		);
		return stdout;
	};

	it('reaches this machine and nothing else', async () => {
		const server = createServer((_request, response) => response.end('here'));
		await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
		const { port } = server.address() as AddressInfo;
		const tried = JSON.parse(
			await inSite(`
				import net from 'node:net';
				import tls from 'node:tls';
				import https from 'node:https';
				const outcome = async (attempt) => {
					try { return await attempt(); } catch (cause) { return String(cause.cause?.message ?? cause.message); }
				};
				console.log(JSON.stringify({
					loopback: await outcome(async () => (await fetch('http://127.0.0.1:${port}')).text()),
					fetch: await outcome(() => fetch('https://db.example.com/sql')),
					https: await outcome(() => new Promise((done, fail) => https.get('https://db.example.com', done).on('error', fail))),
					tcp: await outcome(() => net.connect(5432, 'db.example.com')),
					tls: await outcome(() => tls.connect({ host: '192.0.2.1', port: 443 })),
					socket: await outcome(() => new WebSocket('wss://db.example.com/v2')),
				}));
			`),
		);
		server.close();
		expect(tried).toEqual({
			loopback: 'here',
			fetch: expect.stringContaining('does not connect to db.example.com'),
			https: expect.stringContaining('does not connect to db.example.com'),
			tcp: expect.stringContaining('does not connect to db.example.com'),
			tls: expect.stringContaining('does not connect to 192.0.2.1'),
			socket: expect.stringContaining('does not connect to wss://db.example.com/v2'),
		});
	});
});
