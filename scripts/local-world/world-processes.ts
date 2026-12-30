import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { WorldPlaces } from './world-places.ts';

const POLL_MS = 100;
const END_MS = 5_000;
const LOG_LINES_SHOWN = 30;

export type WorldProcess = 'redis' | 'bridge' | 'site';

export const lastLinesOf = (logFile: string) =>
	readFileSync(logFile, 'utf8').trimEnd().split('\n').slice(-LOG_LINES_SHOWN).join('\n');

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const pidFile = (places: WorldPlaces, name: WorldProcess) => join(places.processes, name);

/** The recorded process, unless its id went to another program while the machine was paused. */
function ownProcess(places: WorldPlaces, name: WorldProcess): number | null {
	if (!existsSync(pidFile(places, name))) return null;
	const pid = Number(readFileSync(pidFile(places, name), 'utf8'));
	try {
		return execFileSync('ps', ['-ww', '-o', 'args=', '-p', String(pid)], { encoding: 'utf8' }).includes(places.folder)
			? pid
			: null;
	} catch {
		return null;
	}
}

const signalGroup = (pid: number, signal: NodeJS.Signals | 0) => {
	try {
		return process.kill(-pid, signal);
	} catch {
		return false;
	}
};

export async function endProcess(places: WorldPlaces, name: WorldProcess): Promise<void> {
	const pid = ownProcess(places, name);
	if (pid !== null) {
		signalGroup(pid, 'SIGTERM');
		for (let waited = 0; signalGroup(pid, 0) && waited < END_MS; waited += POLL_MS) await pause(POLL_MS);
		signalGroup(pid, 'SIGKILL');
	}
	rmSync(pidFile(places, name), { force: true });
}

export async function startProcess(
	places: WorldPlaces,
	name: WorldProcess,
	command: { program: string; args: string[]; env: Record<string, string>; cwd: string },
	isReady: () => Promise<boolean>,
	deadlineMs: number,
): Promise<void> {
	await endProcess(places, name);
	mkdirSync(places.processes, { recursive: true });
	mkdirSync(places.logs, { recursive: true });
	const logFile = join(places.logs, `${name}.log`);
	const log = openSync(logFile, 'w');
	const child: ChildProcess = spawn(command.program, command.args, {
		cwd: command.cwd,
		env: command.env,
		detached: true,
		stdio: ['ignore', log, log],
	});
	let failure: Error | null = null;
	child.once('error', (cause) => {
		failure = cause;
	});
	child.unref();
	if (child.pid) writeFileSync(pidFile(places, name), String(child.pid));

	const deadline = performance.now() + deadlineMs;
	while (!(await isReady())) {
		if (failure || child.exitCode !== null || performance.now() > deadline) {
			const lastLines = lastLinesOf(logFile);
			await endProcess(places, name);
			throw new Error(`${name} did not start. ${failure ?? ''}\n${lastLines}\n(${logFile})`);
		}
		await pause(POLL_MS);
	}
}
