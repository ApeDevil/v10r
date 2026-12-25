import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { comparePerApp } from '../application-delivery/statistics.mjs';

const read = (path) => JSON.parse(readFileSync(join(import.meta.dirname, 'results', path), 'utf8'));
const middle = (values) => {
	const sorted = [...values].sort((a, b) => a - b);
	return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.ceil((sorted.length - 1) / 2)]) / 2;
};

export function growthOf(app) {
	const resources = read(`${app}/resources.json`);
	const { runs } = read(`${app}/runs.json`);
	return Object.keys(resources['run-01'].original).map((name) => {
		const pairs = runs.map(({ run, arm }) => ({
			arm,
			before: resources[run].original[name],
			after: resources[run].changed[name],
		}));
		const grownIn = (arm) => pairs.filter((pair) => pair.arm === arm).map(({ before, after }) => after - before);
		const against = (arm) => comparePerApp([{ one: grownIn(arm), other: grownIn('docs') }]).p;
		return {
			name,
			before: middle(pairs.map(({ before }) => before)),
			after: middle(pairs.map(({ after }) => after)),
			growth: middle(pairs.map(({ before, after }) => after - before)),
			rose: pairs.filter(({ before, after }) => after > before).length,
			fell: pairs.filter(({ before, after }) => after < before).length,
			...Object.fromEntries(['cards', 'mcp', 'docs'].map((arm) => [arm, middle(grownIn(arm))])),
			cardsP: against('cards'),
			mcpP: against('mcp'),
		};
	});
}

if (import.meta.main) for (const app of ['asset-list', 'asset-workspace']) console.table(growthOf(app));
