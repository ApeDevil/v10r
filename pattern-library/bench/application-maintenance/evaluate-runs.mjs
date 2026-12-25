import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

const [target, state, only] = process.argv.slice(2);
if (!['original', 'changed'].includes(state))
	throw new Error('Give the folder of an application and original or changed');
const folder = resolve(target);
const { app, runs } = JSON.parse(readFileSync(join(folder, 'operator/index.json'), 'utf8'));
const results = join(folder, 'operator', state);
mkdirSync(results, { recursive: true });
const run = promisify(execFile);
const waiting = runs.filter(
	({ run: name }) => (!only || only.split(',').includes(name)) && !existsSync(join(results, `${name}.json`)),
);

const line = async () => {
	for (let entry = waiting.shift(); entry; entry = waiting.shift()) {
		const original = join(folder, 'operator/originals', entry.run);
		const application = state === 'original' ? original : join(folder, entry.run, 'app');
		const args = [join(import.meta.dirname, 'evaluate.mjs'), application, app, original];
		const { stdout } = await run('node', args, { maxBuffer: 1 << 26 });
		writeFileSync(join(results, `${entry.run}.json`), stdout);
		const { built, checks } = JSON.parse(stdout);
		const missed = checks.filter(({ passed, added }) => !passed && (state === 'changed' || !added));
		console.log(entry.run, entry.arm, built, missed.map(({ id }) => id).join(' ') || 'nothing missed');
	}
};
await Promise.all([line(), line()]);
