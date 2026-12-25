import { execFile } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { FAULTS, LENDING } from './calibration/lending.mjs';

const here = import.meta.dirname;
const app = process.argv[2];
if (!FAULTS[app]) throw new Error('Give asset-list or asset-workspace');
const unchanged = join(here, '../application-delivery/calibration', app);
const run = promisify(execFile);

function rewrite(folder, file, changes) {
	const path = join(folder, file);
	let source = readFileSync(path, 'utf8');
	for (const [from, to] of changes) {
		if (!source.includes(from)) throw new Error(`Not in ${file}: ${from}`);
		source = source.replace(from, () => to);
	}
	writeFileSync(path, source);
}

async function evaluated(fault, rounds, only) {
	const folder = mkdtempSync(join(tmpdir(), 'planted-'));
	try {
		cpSync(unchanged, folder, { recursive: true });
		for (const [file, changes] of Object.entries(LENDING[app])) rewrite(folder, file, changes);
		if (fault) rewrite(folder, fault.file, [fault.change]);
		const args = [join(here, 'evaluate.mjs'), folder, app, unchanged, rounds, ...(only ? [only] : [])];
		const { stdout } = await run('node', args, { maxBuffer: 1 << 26 });
		return JSON.parse(stdout).checks;
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
}

const waiting = [...FAULTS[app]];
const outcomes = [];
const line = async () => {
	for (let fault = waiting.shift(); fault; fault = waiting.shift()) {
		const [{ passed, reason }] = await evaluated(fault, 1, fault.check);
		outcomes.push({ check: fault.check, removed: fault.change[0].trim().slice(0, 70), caught: !passed, reason });
	}
};
await Promise.all([line(), line(), line()]);
const missed = (await evaluated(null, 1)).filter(({ passed }) => !passed);
console.log(JSON.stringify({ app, planted: outcomes.length, missed, outcomes }, null, '\t'));
process.exitCode = missed.length === 0 && outcomes.every(({ caught }) => caught) ? 0 : 1;
