import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { files, permissions } from './chromium.ts';
import type { FolderFindings } from './desktop.ts';
import { fallback } from './fallback.ts';

const HERE = import.meta.dirname;
const ARMS: Record<string, (shots?: string) => Promise<FolderFindings>> = {
	permissions: (shots) => permissions(HERE, shots),
	files: (shots) => files(HERE, shots),
	'fallback-chromium': () => fallback(HERE, 'chromium', 4596),
	'fallback-firefox': () => fallback(HERE, 'firefox', 4597),
	'fallback-webkit': () => fallback(HERE, 'webkit', 4598),
};

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: { arm: { type: 'string' }, into: { type: 'string' }, shots: { type: 'string' }, write: { type: 'string' } },
});

if (values.arm && values.into) {
	const findings = await ARMS[values.arm](values.shots).catch((error: Error & { findings?: FolderFindings }) => ({
		...error.findings,
		stopped: error.message,
	}));
	writeFileSync(values.into, JSON.stringify(findings));
} else {
	const answers = mkdtempSync(join(tmpdir(), 'folder-access-answers-'));
	const shots = values.shots && resolve(values.shots);
	if (shots) mkdirSync(shots, { recursive: true });
	const arms = positionals.length > 0 ? positionals : Object.keys(ARMS);
	const results: Record<string, FolderFindings> = {};
	await Promise.all(
		arms.map(async (arm) => {
			const into = join(answers, `${arm}.json`);
			const probe = ['node', '--experimental-strip-types', '--no-warnings', join(HERE, 'probe.ts')];
			const child = [...probe, '--arm', arm, '--into', into, ...(shots ? ['--shots', shots] : [])];
			const session = ['sh', '-c', 'openbox >/dev/null 2>&1 & sleep 1; "$@"; kill $!', 'sh', ...child];
			const display = spawn('xvfb-run', ['-a', '-s', '-screen 0 1000x700x24', ...session], {
				stdio: ['ignore', 'ignore', 'inherit'],
			});
			await new Promise((done) => display.on('close', done));
			results[arm] = JSON.parse(readFileSync(into, 'utf8'));
		}),
	);
	rmSync(answers, { recursive: true });
	const report = `${JSON.stringify(Object.fromEntries(arms.map((arm) => [arm, results[arm]])), null, '\t')}\n`;
	if (values.write) writeFileSync(values.write, report);
	else process.stdout.write(report);
	process.exitCode = Object.values(results).some((findings) => 'stopped' in findings) ? 1 : 0;
}
