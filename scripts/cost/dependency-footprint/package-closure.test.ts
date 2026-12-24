import { describe, expect, it } from 'vitest';
import { type InstalledPackage, packagePathOf, removablePackages } from './package-closure.ts';

const installed = (entries: Record<string, string[]>) =>
	new Map<string, InstalledPackage>(
		Object.entries(entries).map(([path, needs]) => [
			path,
			{ path, name: path.slice(path.lastIndexOf('node_modules/') + 13), needs },
		]),
	);

const graph = installed({
	'node_modules/heavy': ['shared', 'only-heavy'],
	'node_modules/light': ['shared'],
	'node_modules/only-heavy': ['shared'],
	'node_modules/only-heavy/node_modules/shared': [],
	'node_modules/shared': [],
	'node_modules/wrapper': ['light'],
});
const roots = ['heavy', 'light', 'wrapper'];

describe('removablePackages', () => {
	it('counts a nested copy and leaves a package another root still needs', () => {
		expect([...removablePackages(graph, roots, ['heavy'])].sort()).toEqual([
			'node_modules/heavy',
			'node_modules/only-heavy',
			'node_modules/only-heavy/node_modules/shared',
		]);
	});

	it('frees nothing when another root brings the candidate back', () => {
		expect(removablePackages(graph, roots, ['light']).size).toBe(0);
	});

	it('frees what candidates only share with each other', () => {
		expect(removablePackages(graph, roots, ['heavy', 'light', 'wrapper']).size).toBe(graph.size);
	});
});

describe('packagePathOf', () => {
	it.each([
		['a.func/node_modules/@s/p/dist/i.js', 'node_modules/@s/p'],
		['/repo/node_modules/a/node_modules/b/i.js', 'node_modules/a/node_modules/b'],
		['a.func/.svelte-kit/index.js', null],
	])('%s belongs to %s', (file, path) => {
		expect(packagePathOf(file)).toBe(path);
	});
});
