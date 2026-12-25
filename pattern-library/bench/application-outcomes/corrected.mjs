import { spawnSync } from 'node:child_process';
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const here = import.meta.dirname;
const { corrections } = JSON.parse(readFileSync(join(here, 'plan.json'), 'utf8'));
const [script, ...rest] = process.argv.slice(2);
if (!script) throw new Error('Give score.mjs, evaluate.mjs or calibrate.mjs and its arguments');
const copy = join(here, `../application-delivery-corrected-${process.pid}`);
cpSync(join(here, '../application-delivery'), copy, { recursive: true });
try {
	for (const [file, changes] of Object.entries(corrections)) {
		let source = readFileSync(join(copy, file), 'utf8');
		for (const [from, to] of changes) {
			if (source.split(from).length !== 2) throw new Error(`Not exactly once in ${file}: ${from}`);
			source = source.replace(from, () => to);
		}
		writeFileSync(join(copy, file), source);
	}
	const command = ['--unhandled-rejections=warn', join(copy, script), ...rest];
	process.exitCode = spawnSync('node', command, { stdio: 'inherit' }).status ?? 1;
} finally {
	rmSync(copy, { recursive: true });
}
