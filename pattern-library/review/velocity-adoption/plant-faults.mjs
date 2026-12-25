import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const FAULTS = [
	['shared-cache', 'src/index.ts', 'owner ?? null, input', 'null, input', 'the key leaves out the owner'],
	['shared-cache', 'src/index.ts', '(0.95 + Math.random() * 0.1)', '1', 'values written together age together'],
	['shared-cache', 'src/index.ts', 'if (!claimed) return;', '', 'every process renews'],
	['shared-cache', 'src/index.ts', 'keepAlive?.(renewal);', '', 'the renewal is left to chance'],
	[
		'shared-cache',
		'src/index.ts',
		'JSON.stringify(kept), { expiresInSeconds }',
		'JSON.stringify(kept), { expiresInSeconds: policy.freshSeconds }',
		'the store drops a value before its stale window ends',
	],
	['expensive-exports', 'src/index.ts', 'job.owner, ', '', 'owners share a rendering'],
	[
		'expensive-exports',
		'src/index.ts',
		'joinable.delete(key);\n\t\t\t\t\tjoined.stop',
		'running--;\n\t\t\t\t\tjoinable.delete(key);\n\t\t\t\t\tjoined.stop',
		'the place is given back before the rendering ends',
	],
	['expensive-exports', 'src/index.ts', 'if (--joined.waiting > 0 ||', 'if (', 'one who leaves stops the others'],
	['dependency-guard', 'src/index.ts', 'Math.random() * Math.min', 'Math.min', 'a pause without chance'],
	[
		'dependency-guard',
		'src/index.ts',
		"if (typeof retryAfterMs === 'number')",
		'if (false)',
		'a requested pause is ignored',
	],
	['dependency-guard', 'src/index.ts', 'if (callerFault) return;', '', 'faults of the caller count'],
	[
		'dependency-guard',
		'src/index.ts',
		'Math.min(left(), options.attemptMs ?? Number.POSITIVE_INFINITY)',
		'(options.attemptMs ?? left())',
		'an attempt outlasts the request',
	],
	['answer-first', 'src/index.ts', '&& !stored', '', 'an answer that caches store tells the steps'],
	[
		'answer-first',
		'src/index.ts',
		"name.replace(/[^\\w-]/g, '_').slice(0, 40)",
		'name',
		'step names go into the header as they are',
	],
	[
		'answer-first',
		'src/index.ts',
		"error instanceof Error ? error.name : 'unknown'",
		'error',
		'the log holds the error text',
	],
	[
		'busy-page',
		'src/main.ts',
		'const SMALL_FILE_BYTES = 64 * 1024',
		'const SMALL_FILE_BYTES = 1e9',
		'everything is counted on the main thread',
	],
	['busy-page', 'src/count.ts', '> LONGEST_STRETCH_MS', '> 1e9', 'the worker never pauses, so it cannot be ended'],
	['busy-page', 'src/main.ts', 'if (current !== run) return;', '', 'an earlier file still shows its result'],
	['busy-page', 'src/main.ts', '\tsetTimeout(loadGlossary, GLOSSARY_WAIT_MS);\n', '', 'idle work without a time limit'],
	[
		'size-gate',
		'src/shell.ts',
		"document.querySelector('#open-chart')",
		"import('./vendor/chart').catch(() => {});\n\ndocument.querySelector('#open-chart')",
		'the library is fetched before it is needed',
	],
	['size-gate', 'scripts/size.mjs', "if (mode !== 'production')", 'if (false)', 'a development build is measured'],
];

const [projects] = process.argv.slice(2);
if (!existsSync(projects ?? '')) throw new Error('Give the folder that holds one built project per need');

async function tried([need, path, wanted, planted, title]) {
	const folder = mkdtempSync(join(tmpdir(), 'planted-'));
	cpSync(join(projects, need), folder, { recursive: true });
	const source = readFileSync(join(folder, path), 'utf8');
	if (!source.includes(wanted)) throw new Error(`${title}: the text to change is not there`);
	writeFileSync(
		join(folder, path),
		source.replace(wanted, () => planted),
	);
	spawnSync('npm', ['run', 'build'], { cwd: folder });
	const check = spawn('node', [join(import.meta.dirname, 'checks', `${need}.mjs`), folder]);
	let output = '';
	check.stdout.on('data', (text) => (output += text));
	await new Promise((done) => check.on('close', done));
	rmSync(folder, { recursive: true, force: true });
	const failed = JSON.parse(output).results.filter(({ passed }) => !passed);
	return { need, title, caught: failed.length > 0, by: failed.map(({ name }) => name) };
}

const waiting = [...FAULTS];
const results = [];
const line = async () => {
	for (let fault = waiting.shift(); fault; fault = waiting.shift()) results.push(await tried(fault));
};
await Promise.all([line(), line(), line()]);
console.log(JSON.stringify(results, null, '\t'));
process.exitCode = results.every(({ caught }) => caught) ? 0 : 1;
