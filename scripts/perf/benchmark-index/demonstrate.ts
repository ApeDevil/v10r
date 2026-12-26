/** Plants each regression in a copy of the tree, compares, restores and compares again. `--only <part of a file name>` */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { CountOutcome } from './benchmark-index.ts';
import { COUNT_REGRESSIONS } from './planted-regressions.ts';

const ROOT = resolve(import.meta.dirname, '../../..');
const COMPARED = ['mcp', 'pattern-library', 'scripts', 'src/lib', 'docs', 'package.json', 'tsconfig.json'];

interface Comparison {
	exit: number | null;
	worse: string[];
	better: string[];
	values: Record<string, string>;
}

function copyOfTree(): string {
	const copy = mkdtempSync(join(tmpdir(), 'benchmark-index-'));
	const listed = spawnSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...COMPARED], {
		cwd: ROOT,
		maxBuffer: 1 << 28,
	});
	const packed = spawnSync('tar', ['-C', ROOT, '--null', '-T', '-', '-cf', '-'], {
		input: listed.stdout,
		maxBuffer: 1 << 30,
	});
	const unpacked = spawnSync('tar', ['-C', copy, '-xf', '-'], { input: packed.stdout });
	if (packed.status !== 0 || unpacked.status !== 0) throw new Error(`copy failed: ${packed.stderr}${unpacked.stderr}`);
	symlinkSync(join(ROOT, 'node_modules'), join(copy, 'node_modules'));
	return copy;
}

function compareIn(tree: string): Comparison {
	const run = spawnSync('bun', ['scripts/perf/benchmark-index/compare.ts', '--json'], { cwd: tree, encoding: 'utf8' });
	if (!run.stdout.startsWith('[')) throw new Error(`the comparison did not run: ${run.stderr}`);
	const rows = JSON.parse(run.stdout) as { id: string; baseline: number; value: number; outcome: CountOutcome }[];
	const named = (outcome: CountOutcome) => rows.filter((row) => row.outcome === outcome).map((row) => row.id);
	return {
		exit: run.status,
		worse: named('worse'),
		better: named('better'),
		values: Object.fromEntries(rows.map(({ id, baseline, value }) => [id, `${baseline} -> ${value}`])),
	};
}

const at = process.argv.indexOf('--only');
const only = at === -1 ? '' : (process.argv[at + 1] ?? '');
const planted = COUNT_REGRESSIONS.filter(({ file }) => file.includes(only));
if (planted.length === 0) throw new Error(`no planted regression touches ${only}`);

const copy = copyOfTree();
let missed = 0;
const passes = ({ exit, worse }: Comparison) => exit === 0 && worse.length === 0;
try {
	const untouched = compareIn(copy);
	console.log(`untouched  exit ${untouched.exit}`);
	if (!passes(untouched)) throw new Error(`the untouched copy is already worse: ${untouched.worse.join(', ')}`);
	for (const { what, file, from, to, worsens } of planted) {
		const path = join(copy, file);
		const original = readFileSync(path, 'utf8');
		if (original.split(from).length !== 2) throw new Error(`${file} no longer holds the planted place once: ${from}`);
		writeFileSync(
			path,
			original.replace(from, () => to),
		);
		const broken = compareIn(copy);
		writeFileSync(path, original);
		const noticed = broken.exit === 1 && worsens.every((id) => broken.worse.includes(id));
		if (!noticed) missed++;
		console.log(`${noticed ? 'noticed  ' : 'MISSED   '}  exit ${broken.exit}  ${what}`);
		for (const id of new Set([...worsens, ...broken.worse, ...broken.better]))
			console.log(`             ${id}: ${broken.values[id]}${worsens.includes(id) ? '' : '  (also moved)'}`);
	}
	const restored = compareIn(copy);
	console.log(`restored   exit ${restored.exit}`);
	if (!passes(restored)) missed++;
} finally {
	rmSync(copy, { recursive: true, force: true });
}
process.exitCode = missed > 0 ? 1 : 0;
