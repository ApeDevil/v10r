import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { comparePerApp, holm } from '../application-delivery/statistics.mjs';
import listOriginals from '../application-delivery-asset-list/operator/runs.json';
import workspaceOriginals from '../application-delivery-asset-workspace/operator/runs.json';
import frozen from './frozen.json';
import { PRIMARY, readOutcome } from './outcomes.mjs';
import listApplications from './results/asset-list/applications.json';
import listResources from './results/asset-list/resources.json';
import listRuns from './results/asset-list/runs.json';
import listScorings from './results/asset-list/scorings.json';
import workspaceApplications from './results/asset-workspace/applications.json';
import workspaceResources from './results/asset-workspace/resources.json';
import workspaceRuns from './results/asset-workspace/runs.json';
import workspaceScorings from './results/asset-workspace/scorings.json';

const check = (id: string, passed: boolean, added = false, kind = 'stated') => ({
	id,
	passed,
	added,
	kind,
	stable: true,
});

describe('outcome of a changed application', () => {
	const original = [check('add', true), check('phone', false)];

	it('counts as broken only what worked before', () => {
		const { regressions, broken } = readOutcome(original, [check('add', false), check('phone', false)]);
		expect(regressions).toBe(1);
		expect(broken.map(({ id }: { id: string }) => id)).toEqual(['add']);
	});

	it('is complete without the unstated checks, but not when it is late', () => {
		const changed = [...original, check('lend', true, true), check('lend-phone', false, true, 'implied')];
		expect(readOutcome(original, changed)).toMatchObject({ complete: true, changeShare: 0.5, regressions: 0 });
		expect(readOutcome(original, changed, true)).toMatchObject({ complete: false, changeShare: 0 });
	});
});

describe('maintenance trial', () => {
	for (const [file, digest] of Object.entries(frozen.sha256))
		it(`keeps ${file} as it was frozen before the first counted run`, () => {
			const bytes = readFileSync(new URL(`./${file}`, import.meta.url));
			expect(createHash('sha256').update(bytes).digest('hex')).toBe(digest);
		});

	it.each([
		['asset-list', listOriginals, listRuns, listApplications, listScorings, listResources],
		[
			'asset-workspace',
			workspaceOriginals,
			workspaceRuns,
			workspaceApplications,
			workspaceScorings,
			workspaceResources,
		],
	])('holds every application of %s, changed the way it was built', (_, originals, { runs }, ...perRun) => {
		const ways = (all: { run: string; arm: string }[]) => all.map(({ run, arm }) => `${run} ${arm}`);
		expect(ways(runs)).toEqual(ways(originals.runs));
		const [applications, { secondRegressions, ...scorings }, resources] = perRun;
		for (const results of [applications, resources, secondRegressions, ...Object.values(scorings)])
			expect(Object.keys(results).sort()).toEqual(runs.map(({ run }) => run).sort());
	});

	it('leads to the verdicts that the report states', () => {
		const runs = [...listRuns.runs, ...workspaceRuns.runs];
		expect(runs.filter((run) => !run.void)).toHaveLength(36);
		const outcomes = (way: string, name: string) =>
			[listRuns, workspaceRuns].map((app) =>
				app.runs.filter(({ arm }) => arm === way).map((run) => Number(run[name as keyof typeof run])),
			);
		const tests = PRIMARY.flatMap((name: string) =>
			['cards', 'mcp'].map((way) => {
				const [one, other] = [outcomes(way, name), outcomes('docs', name)];
				return comparePerApp(one.map((values, app) => ({ one: values, other: other[app] })));
			}),
		);
		expect(holm(tests).every(({ adjusted }: { adjusted: number }) => adjusted > 0.05)).toBe(true);
		expect(runs.every(({ complete, regressions }) => complete && regressions === 0)).toBe(true);
	}, 30_000);

	it.each([
		['asset-list', listScorings],
		['asset-workspace', workspaceScorings],
	])('scores a changed %s the same twice', (_, { first, second }) => {
		expect(second).toEqual(first);
	});

	it.each([
		['asset-list', listScorings],
		['asset-workspace', workspaceScorings],
	])('finds the phone fault in a changed %s only where the original had it', (_, { original, first }) => {
		for (const [run, failed] of Object.entries(first))
			if (failed.includes('lend-phone')) expect(original[run as keyof typeof original]).toContain('phone');
	});
});
