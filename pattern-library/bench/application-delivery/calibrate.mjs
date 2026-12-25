import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FAULTS } from './calibration/faults.mjs';
import { evaluateApplication } from './evaluate.mjs';

const here = import.meta.dirname;
const [app, only] = process.argv.slice(2);
if (!FAULTS[app])
	throw new Error('Give asset-list or asset-workspace, and if wanted one check id or a part such as 1/2');

async function planted({ check, file, changes }) {
	const folder = mkdtempSync(join(tmpdir(), 'planted-'));
	try {
		cpSync(join(here, 'calibration', app), folder, { recursive: true });
		let source = readFileSync(join(folder, file), 'utf8');
		for (const [from, to] of changes) {
			if (!source.includes(from)) throw new Error(`Not in ${file}: ${from}`);
			source = source.replace(from, () => to);
		}
		writeFileSync(join(folder, file), source);
		const { results } = await evaluateApplication(folder, app, { only: [check], parallel: 1 });
		const [{ passed, reason }] = results;
		return { check, file, removed: changes[0][0].trim().split('\n')[0].slice(0, 70), caught: !passed, reason };
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
}

const [part, parts] = only?.includes('/') ? only.split('/').map(Number) : [1, 1];
const chosen = FAULTS[app].filter(({ check }) => !only || only.includes('/') || check === only);
const waiting = chosen.filter((_, index) => index % parts === part - 1);
const outcomes = [];
const line = async () => {
	for (let fault = waiting.shift(); fault; fault = waiting.shift()) outcomes.push(await planted(fault));
};
await Promise.all(Array.from({ length: 6 }, line));
const reference = await evaluateApplication(join(here, 'calibration', app), app);
const correct = reference.results.every(({ passed }) => passed);
console.log(JSON.stringify({ app, correct, planted: outcomes.length, outcomes }, null, '\t'));
process.exitCode = correct && outcomes.every(({ caught }) => caught) ? 0 : 1;
