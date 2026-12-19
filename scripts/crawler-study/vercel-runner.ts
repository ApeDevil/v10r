import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

export interface VercelRun {
	exitCode: number;
	stdout: string;
	stderr: string;
}

export type VercelRunner = (args: string[]) => Promise<VercelRun>;

export function vercelBinary(cwd: string = process.cwd()): string {
	if (process.env.VERCEL_BIN) return process.env.VERCEL_BIN;
	const local = join(cwd, 'node_modules', '.bin', 'vercel');
	return existsSync(local) ? local : 'vercel';
}

export function spawnVercel(binary: string = vercelBinary()): VercelRunner {
	return (args) =>
		new Promise((resolve) => {
			const child = spawn(binary, [...args, '--no-color'], { env: { ...process.env, FORCE_COLOR: '0' } });
			const stdout: Buffer[] = [];
			const stderr: Buffer[] = [];
			child.stdout.on('data', (chunk: Buffer) => stdout.push(chunk));
			child.stderr.on('data', (chunk: Buffer) => stderr.push(chunk));
			child.on('error', (error) => resolve({ exitCode: 127, stdout: '', stderr: String(error) }));
			child.on('close', (code) =>
				resolve({
					exitCode: code ?? 1,
					stdout: Buffer.concat(stdout).toString('utf8'),
					stderr: Buffer.concat(stderr).toString('utf8'),
				}),
			);
		});
}
