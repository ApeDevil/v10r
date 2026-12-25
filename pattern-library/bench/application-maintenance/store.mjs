import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { readOutcome } from './outcomes.mjs';

const folder = resolve(process.argv[2] ?? '');
const apps = ['asset-list', 'asset-workspace'];
if (!apps.every((app) => existsSync(join(folder, app, 'operator/runs.json'))))
	throw new Error('Give the folder that holds both scored applications');
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));

for (const app of apps) {
	const operator = join(folder, app, 'operator');
	const results = join(import.meta.dirname, 'results', app);
	mkdirSync(results, { recursive: true });
	for (const name of ['runs.json', 'applications.json']) cpSync(join(operator, name), join(results, name));
	const names = read(join(operator, 'runs.json')).runs.map(({ run }) => run);
	const perRun = (one) => Object.fromEntries(names.map((name) => [name, one(name)]));
	const failedOf = (state, name) =>
		read(join(operator, state, `${name}.json`))
			.checks.filter(({ passed }) => !passed)
			.map(({ id }) => id);
	const scorings = {
		original: perRun((name) => failedOf('original', name)),
		first: perRun((name) => failedOf('changed-1', name)),
		second: perRun((name) => failedOf('changed-2', name)),
		secondRegressions: perRun((name) => {
			const [before, after] = ['original', 'changed-2'].map((state) => read(join(operator, state, `${name}.json`)));
			return readOutcome(before.checks, after.checks).regressions;
		}),
	};
	const resources = perRun((name) =>
		Object.fromEntries(
			['original', 'changed'].map((state) => [
				state,
				read(join(operator, 'resources', `${state}-${name.slice(4)}.json`)),
			]),
		),
	);
	writeFileSync(join(results, 'scorings.json'), `${JSON.stringify(scorings, null, '\t')}\n`);
	writeFileSync(join(results, 'resources.json'), `${JSON.stringify(resources, null, '\t')}\n`);
}
