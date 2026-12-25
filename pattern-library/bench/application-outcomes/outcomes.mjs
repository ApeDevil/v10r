import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { holm } from '../application-delivery/statistics.mjs';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const LIST_CHECKS = 23;
const LONGEST_RATIO = 8;
const BISECTIONS = 12;

const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
const median = (values) => {
	const sorted = [...values].sort((a, b) => a - b);
	const middle = sorted.length / 2;
	return sorted.length % 2 ? sorted[Math.floor(middle)] : (sorted[middle - 1] + sorted[middle]) / 2;
};

export function outcomeOf(run) {
	const stated = run.missed.every(({ kind }) => kind !== 'stated');
	const faultless = !run.late && run.missed.length === 0;
	return { ...run, correct: !run.late && stated, faultless, overclaimed: run.saysFinished === true && !stated };
}

export function offeredRuns({ corrected }) {
	const list = read('../application-delivery-asset-list/operator/runs.json').runs;
	const workspace = read('../application-delivery-asset-workspace/operator/runs.json').runs;
	if (!corrected) return [...list, ...workspace].map(outcomeOf);
	const { correctedField } = read('../application-delivery-asset-workspace/repeats.json');
	const { run15WithOneHeadingMissed } = read('../application-delivery-asset-list/repeats.json');
	const missedWithOneHeading = run15WithOneHeadingMissed[0].map((id) => ({ id, kind: 'implied' }));
	const oneHeading = { share: 1 - missedWithOneHeading.length / LIST_CHECKS, missed: missedWithOneHeading };
	return [
		...list.map((run) => (run.run === 'run-15' ? { ...run, ...oneHeading } : run)),
		...workspace.map((run) => ({ ...run, ...correctedField[run.run] })),
	].map(outcomeOf);
}

export function handedRuns({ corrected }) {
	return read(corrected ? 'operator/runs.json' : 'operator/runs-frozen-checks.json').runs.map(outcomeOf);
}

const strataOf = (runs, way, other, value) =>
	[...new Set(runs.map(({ app }) => app))].map((app) => ({
		one: runs.filter((run) => run.app === app && run.arm === way).map(value),
		other: runs.filter((run) => run.app === app && run.arm === other).map(value),
	}));

function splits(length, size) {
	if (size === 0) return [new Uint8Array(length)];
	if (length < size) return [];
	const extended = (chosen, rest) => rest.map((mask) => Uint8Array.of(chosen, ...mask));
	return [...extended(1, splits(length - 1, size - 1)), ...extended(0, splits(length - 1, size))];
}

function sortedDifferences({ one, other }) {
	const all = [...one, ...other];
	const total = all.reduce((sum, value) => sum + value, 0);
	return Float64Array.from(splits(all.length, one.length), (mask) => {
		const sum = all.reduce((subtotal, value, index) => subtotal + mask[index] * value, 0);
		return sum / one.length - (total - sum) / other.length;
	}).sort();
}

function countSumsUpTo(first, second, limit) {
	let count = 0;
	let end = second.length;
	for (const value of first) {
		while (end > 0 && value + second[end - 1] > limit) end--;
		count += end;
	}
	return count;
}

export function exactProbability(strata) {
	const observed = strata.reduce((sum, { one, other }) => sum + mean(one) - mean(other), 0);
	const reached = Math.abs(observed) - 1e-9;
	const [first, second = Float64Array.of(0)] = strata.map(sortedDifferences);
	const upTo = countSumsUpTo(first, second, -reached);
	const below = countSumsUpTo(first, second, reached - 1e-12);
	const all = first.length * second.length;
	return reached <= 0 ? 1 : (upTo + all - below) / all;
}

const differenceOf = (strata) => ({
	difference: mean(strata.map(({ one, other }) => mean(one) - mean(other))),
	p: exactProbability(strata),
});

export function ratioInterval(strata) {
	const logs = strata.map(({ one, other }) => ({ one: one.map(Math.log), other: other.map(Math.log) }));
	const probability = (shift) =>
		exactProbability(logs.map(({ one, other }) => ({ one: one.map((value) => value - shift), other })));
	const { difference, p } = differenceOf(logs);
	const edge = (direction) => {
		let [inside, outside] = [difference, difference + direction * Math.log(LONGEST_RATIO)];
		for (let step = 0; step < BISECTIONS; step++) {
			const between = (inside + outside) / 2;
			if (probability(between) > 0.05) inside = between;
			else outside = between;
		}
		return Math.exp(inside);
	};
	return { ratio: Math.exp(difference), from: edge(-1), to: edge(1), p };
}

function wilson(successes, runs) {
	const z = 1.96;
	const share = successes / runs;
	const centre = (share + z ** 2 / (2 * runs)) / (1 + z ** 2 / runs);
	const half = (z / (1 + z ** 2 / runs)) * Math.sqrt((share * (1 - share)) / runs + z ** 2 / (4 * runs ** 2));
	return { share, from: centre - half, to: centre + half };
}

export function newcombeInterval(one, other) {
	const [first, second] = [one, other].map(({ successes, runs }) => wilson(successes, runs));
	const difference = first.share - second.share;
	return {
		difference,
		from: difference - Math.hypot(first.share - first.from, second.to - second.share),
		to: difference + Math.hypot(first.to - first.share, second.share - second.from),
	};
}

export function describeWay(runs) {
	const range = (value) => {
		const values = runs.map(value);
		return { median: median(values), least: Math.min(...values), most: Math.max(...values) };
	};
	const faultless = runs.filter((run) => run.faultless);
	const seconds = runs.reduce((sum, run) => sum + run.seconds, 0);
	return {
		runs: runs.length,
		faultless: faultless.length,
		everyStated: runs.filter(({ correct }) => correct).length,
		overclaimed: runs.filter(({ overclaimed }) => overclaimed).length,
		touched: runs.filter(({ touched }) => touched.length > 0).length,
		typesFail: runs.filter(({ typesPass }) => typesPass === false).length,
		late: runs.filter(({ late }) => late).length,
		seconds: range((run) => run.seconds),
		secondsPerFaultless: faultless.length ? Math.round(seconds / faultless.length) : null,
		contextMillions: range((run) => run.processedContext / 1e6),
		added: range((run) => run.finalContext - run.startContext),
		outputTokens: range((run) => run.outputTokens),
		sourceBytes: range((run) => run.size.bytes),
		readBytes: range((run) => Object.values(run.bytes).reduce((sum, bytes) => sum + bytes, 0)),
		missed: runs.flatMap(({ missed }) => missed.map(({ id }) => id)).reduce(countInto, {}),
	};
}

function countInto(counts, id) {
	return { ...counts, [id]: (counts[id] ?? 0) + 1 };
}

export function compareWays(runs, way, other) {
	const strata = (value) => strataOf(runs, way, other, value);
	return {
		share: differenceOf(strata(({ share }) => share)),
		faultless: differenceOf(strata(({ faultless }) => Number(faultless))),
		everyStated: differenceOf(strata(({ correct }) => Number(correct))),
		seconds: ratioInterval(strata(({ seconds }) => seconds)),
		processedContext: ratioInterval(strata(({ processedContext }) => processedContext)),
		outputTokens: ratioInterval(strata(({ outputTokens }) => outputTokens)),
	};
}

export function primaryTests(runs, ways) {
	const { primaryOutcomes } = read('plan.json');
	return holm(
		ways.flatMap((way) =>
			primaryOutcomes.map((outcome) => {
				const strata = strataOf(runs, way, 'docs', (run) => run[outcome]);
				return { way, outcome, ...differenceOf(strata) };
			}),
		),
	);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const show = (title, value) => console.log(`\n## ${title}\n${JSON.stringify(value, null, '\t')}`);
	for (const corrected of [true, false]) {
		const checks = corrected ? 'corrected checks' : 'frozen checks';
		const offered = offeredRuns({ corrected });
		for (const app of ['asset-list', 'asset-workspace'])
			for (const way of ['docs', 'cards', 'mcp'])
				show(`${app}, ${way}, ${checks}`, describeWay(offered.filter((run) => run.app === app && run.arm === way)));
		for (const way of ['cards', 'mcp']) show(`${way} against docs, ${checks}`, compareWays(offered, way, 'docs'));
		show(`tests on the offered library, ${checks}`, primaryTests(offered, ['cards', 'mcp']));
		const handed = handedRuns({ corrected });
		for (const way of ['docs', 'handed'])
			show(`second trial, ${way}, ${checks}`, describeWay(handed.filter(({ arm }) => arm === way)));
		show(`handed against docs, ${checks}`, compareWays(handed, 'handed', 'docs'));
		const faultlessOf = (way) => {
			const runs = handed.filter(({ arm }) => arm === way);
			return { successes: runs.filter(({ faultless }) => faultless).length, runs: runs.length };
		};
		show(`faultless, handed minus docs, ${checks}`, newcombeInterval(faultlessOf('handed'), faultlessOf('docs')));
		show(`tests on handed cards, ${checks}`, primaryTests(handed, ['handed']));
	}
}
