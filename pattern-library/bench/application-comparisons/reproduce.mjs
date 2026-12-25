import { execFile } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import '../application-maintenance/evaluator/corrected.mjs';
import { handedRuns, offeredRuns } from '../application-outcomes/outcomes.mjs';

const ENOUGH_IF_ALIKE = 2;
const TRIALS = {
	'asset-list': { stored: 'application-delivery-asset-list', runs: offeredRuns },
	'asset-workspace': { stored: 'application-delivery-asset-workspace', runs: offeredRuns },
	handed: { stored: 'application-outcomes', runs: handedRuns },
};

const [name, block, target] = process.argv.slice(2);
const trial = TRIALS[name];
const app = name === 'handed' ? 'asset-workspace' : name;
const runs = trial?.runs({ corrected: true }).filter((run) => run.app === app && run.block === Number(block));
if (!runs?.length || !target)
	throw new Error('Give asset-list, asset-workspace or handed, the number of a block, and a new folder');
const folder = resolve(target);
if (existsSync(folder)) throw new Error(`${folder} is there already`);

process.on('unhandledRejection', (error) => {
	if (!/Target.*closed|Timeout .* exceeded/.test(error?.message)) throw error;
});
const { evaluateApplication } = await import('../application-delivery/evaluate.mjs');

const missedIn = (round) =>
	round
		.filter(({ passed }) => !passed)
		.map(({ id }) => id)
		.sort()
		.join(', ');

async function scoreByMajority(place) {
	const { built, rounds } = await evaluateApplication(place, app, { rounds: ENOUGH_IF_ALIKE });
	const alike = new Set(rounds.map(missedIn)).size === 1;
	if (!alike) rounds.push(...(await evaluateApplication(place, app)).rounds);
	const majority = rounds[0].map(({ id }, check) => {
		const passes = rounds.filter((round) => round[check].passed).length;
		return { id, passed: passes > rounds.length / 2 };
	});
	return { built, checks: majority.length, missed: missedIn(majority) };
}

mkdirSync(folder, { recursive: true });
const restore = join(import.meta.dirname, '..', trial.stored, 'restore.mjs');
await Promise.all(runs.map(({ run }) => promisify(execFile)('node', [restore, run, join(folder, run)])));
const rows = [];
for (const { run, arm, missed } of runs) {
	const now = await scoreByMajority(join(folder, run));
	const before = missedIn(missed.map(({ id }) => ({ id, passed: false })));
	rows.push({
		run,
		way: arm,
		builds: now.built,
		checks: now.checks,
		'missed, stored': before || 'none',
		'missed, now': now.missed || 'none',
		same: before === now.missed,
	});
	console.log(`${run} (${arm}) scored`);
}
console.table(rows);
const same = rows.every((row) => row.same);
console.log(same ? 'Every application misses the checks it missed before.' : 'Not the stored result.');
process.exitCode = same ? 0 : 1;
