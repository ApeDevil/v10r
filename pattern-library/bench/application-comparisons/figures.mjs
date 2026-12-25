import { readFileSync, writeFileSync } from 'node:fs';
import { holm } from '../application-delivery/statistics.mjs';
import { PRIMARY } from '../application-maintenance/outcomes.mjs';
import {
	compareWays,
	exactProbability,
	handedRuns,
	newcombeInterval,
	offeredRuns,
	primaryTests,
} from '../application-outcomes/outcomes.mjs';

const APPS = ['asset-list', 'asset-workspace'];
const OFFERS = ['cards', 'mcp'];
const FIGURES = new URL('figures.json', import.meta.url);
const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));

const rounded = (value) => Number(value.toPrecision(4));
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
const spread = (values) => {
	const sorted = [...values].sort((a, b) => a - b);
	const middle = mean([sorted[Math.floor((sorted.length - 1) / 2)], sorted[Math.ceil((sorted.length - 1) / 2)]]);
	return { median: rounded(middle), least: rounded(sorted[0]), most: rounded(sorted.at(-1)) };
};

function changedRuns() {
	return APPS.flatMap((app) => read(`../application-maintenance/results/${app}/runs.json`).runs).map((run) => ({
		...run,
		share: run.changeShare,
		correct: run.complete,
		faultless: run.complete && run.missed.length === 0,
	}));
}

export const TRIALS = {
	'build, library offered': { runs: () => offeredRuns({ corrected: true }), ways: OFFERS },
	'build, cards handed over': { runs: () => handedRuns({ corrected: true }), ways: ['handed'] },
	'later change, library offered': { runs: changedRuns, ways: OFFERS },
};

function conditionOf(trial, app, way, runs) {
	const missed = {};
	for (const { id } of runs.flatMap((run) => run.missed)) missed[id] = (missed[id] ?? 0) + 1;
	return {
		trial,
		app,
		way,
		runs: runs.length,
		lateOrVoid: runs.filter((run) => run.late || run.void).length,
		everyStatedCheck: runs.filter(({ correct }) => correct).length,
		everyCheck: runs.filter(({ faultless }) => faultless).length,
		checksPassed: rounded(mean(runs.map(({ share }) => share))),
		missed,
		wronglyCalledFinished: runs.filter(({ overclaimed }) => overclaimed).length,
		seconds: spread(runs.map(({ seconds }) => seconds)),
		contextMillions: spread(runs.map(({ processedContext }) => processedContext / 1e6)),
		outputTokens: spread(runs.map(({ outputTokens }) => outputTokens)),
	};
}

export function conditions() {
	return Object.entries(TRIALS).flatMap(([trial, { runs, ways }]) => {
		const all = runs();
		return APPS.flatMap((app) =>
			['docs', ...ways].flatMap((way) => {
				const own = all.filter((run) => run.app === app && run.arm === way);
				return own.length ? [conditionOf(trial, app, way, own)] : [];
			}),
		);
	});
}

function changeTests(runs) {
	const values = (app, way, outcome) =>
		runs.filter((run) => run.app === app && run.arm === way).map((run) => run[outcome]);
	return holm(
		OFFERS.flatMap((way) =>
			PRIMARY.map((outcome) => {
				const strata = APPS.map((app) => ({ one: values(app, way, outcome), other: values(app, 'docs', outcome) }));
				const difference = mean(strata.map(({ one, other }) => mean(one) - mean(other)));
				return { way, outcome, difference, p: exactProbability(strata) };
			}),
		),
	);
}

export function fixedTests() {
	return Object.entries(TRIALS).flatMap(([trial, { runs, ways }]) => {
		const all = runs();
		const tests = 'changeShare' in all[0] ? changeTests(all) : primaryTests(all, ways);
		return tests.map(({ way, outcome, difference, p, adjusted }) => ({
			trial,
			way,
			outcome,
			difference: rounded(difference),
			p: rounded(p),
			adjusted: rounded(adjusted),
		}));
	});
}

function intervals() {
	const roundedValues = (values) => Object.fromEntries(Object.entries(values).map(([name, v]) => [name, rounded(v)]));
	return Object.entries(TRIALS).flatMap(([trial, { runs, ways }]) => {
		const all = runs();
		const faultlessOfLarger = (way) => {
			const own = all.filter((run) => run.app === 'asset-workspace' && run.arm === way);
			return { successes: own.filter(({ faultless }) => faultless).length, runs: own.length };
		};
		return ways.map((way) => {
			const { seconds, processedContext } = compareWays(all, way, 'docs');
			return {
				trial,
				way,
				secondsRatio: roundedValues(seconds),
				contextRatio: roundedValues(processedContext),
				everyCheckOnLarger: roundedValues(newcombeInterval(faultlessOfLarger(way), faultlessOfLarger('docs'))),
			};
		});
	});
}

export function smallTasks() {
	const alone = read('../implementation-accuracy/results.json').runs.map((run) => ({
		...run,
		trial: 'small change, library to search (#436)',
		way: run.arm,
	}));
	const handed = read('../smallest-context/results.json').runs.map((run) => ({
		...run,
		trial: `small change, ${run.setting === 'pattern' ? 'pattern' : 'repository'} task, context handed over (#529)`,
		way: run.level,
	}));
	const groups = Object.values(Object.groupBy([...alone, ...handed], ({ trial, way }) => `${trial} ${way}`));
	return groups.map((runs) => ({
		trial: runs[0].trial,
		way: runs[0].way,
		runs: runs.length,
		correct: runs.filter(({ correct }) => correct).length,
		contextMillions: spread(runs.map(({ processedTokens }) => processedTokens / 1e6)),
	}));
}

export const aggregate = () => ({
	conditions: conditions(),
	fixedTests: fixedTests(),
	intervals: intervals(),
	smallTasks: smallTasks(),
});

const range = ({ median, least, most }) => `${median} (${least} to ${most})`;
const interval = ({ ratio, difference, from, to }) => `${ratio ?? difference} (${from} to ${to})`;

function print({ conditions, fixedTests, intervals, smallTasks }) {
	const flat = (row) => ({ ...row, seconds: range(row.seconds), contextMillions: range(row.contextMillions) });
	console.table(
		conditions.map(({ outputTokens, missed, ...row }) => ({
			...flat(row),
			missed: Object.entries(missed)
				.map(([id, times]) => `${id} ${times}`)
				.join(', '),
		})),
	);
	console.table(fixedTests);
	console.table(
		intervals.map(({ trial, way, ...rest }) => ({
			trial,
			way,
			...Object.fromEntries(Object.entries(rest).map(([name, value]) => [name, interval(value)])),
		})),
	);
	console.table(smallTasks.map((row) => ({ ...row, contextMillions: range(row.contextMillions) })));
}

if (import.meta.main) {
	const computed = aggregate();
	if (process.argv[2] === 'write') writeFileSync(FIGURES, `${JSON.stringify(computed, null, '\t')}\n`);
	print(computed);
	const same = JSON.stringify(computed) === JSON.stringify(JSON.parse(readFileSync(FIGURES, 'utf8')));
	console.log(same ? 'Every figure equals figures.json.' : 'figures.json holds other figures.');
	process.exitCode = same ? 0 : 1;
}
