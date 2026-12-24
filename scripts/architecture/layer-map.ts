#!/usr/bin/env bun
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
	type ModuleShape,
	type ModuleTree,
	readTree,
} from '../../pattern-library/architecture-engineering/dependency-analysis/module-graph.ts';
import {
	changedBindings,
	type PassThroughModule,
	passThroughModules,
	withoutPassThrough,
} from '../../pattern-library/architecture-engineering/dependency-analysis/pass-through-modules.ts';

const ROOT = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
const SCANNED = ['src', 'pattern-library', 'mcp', 'scripts', 'tests'];
const NOT_PRODUCTION = /\.(test|spec|fixtures?)\.ts$|\/test\/|^tests\/|^scripts\//;

function readTexts(): Map<string, string> {
	const listed = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '--', ...SCANNED], {
		cwd: ROOT,
		encoding: 'utf8',
		maxBuffer: 64 * 1024 * 1024,
	});
	const paths = listed
		.split('\n')
		.filter((path) => /\.(ts|svelte|js)$/.test(path) && !/\.d\.ts$|\/paraglide\/|\.bundle\.js$/.test(path))
		.filter((path) => existsSync(join(ROOT, path)));
	return new Map(paths.map((path) => [path, readFileSync(join(ROOT, path), 'utf8')]));
}

const importedModules = (shape: ModuleShape) => [
	...new Set(shape.links.flatMap((link) => (link.target && link.form !== 'named-by-string' ? [link.target] : []))),
];

function size({ texts, graph }: ModuleTree) {
	const production = [...graph.values()].filter((shape) => !NOT_PRODUCTION.test(shape.path));
	const links = production.reduce((total, shape) => total + importedModules(shape).length, 0);
	return { files: texts.size, productionFiles: production.length, productionLinks: links };
}

const AREAS: readonly (readonly [string, RegExp])[] = [
	['routes', /^src\/routes\//],
	['components', /^src\/lib\/components\//],
	['server showcases', /^src\/lib\/server\/showcases\//],
	['server db', /^src\/lib\/server\/db\//],
	['server domains', /^src\/lib\/server\//],
	['shared lib', /^src\/lib\//],
	['app entry', /^src\//],
	['pattern library', /^pattern-library\//],
	['mcp stdio', /^mcp\//],
];

const areaOf = (path: string) => AREAS.find(([, pattern]) => pattern.test(path))?.[0] ?? 'other';

function printBoundaries({ graph }: ModuleTree) {
	const crossings = [...graph.values()]
		.filter((shape) => !NOT_PRODUCTION.test(shape.path))
		.flatMap((shape) => importedModules(shape).map((target) => `${areaOf(shape.path)} -> ${areaOf(target)}`));
	console.log('\nproduction links between areas');
	const counted = [...Map.groupBy(crossings, (crossing) => crossing)].toSorted(
		(a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]),
	);
	for (const [crossing, links] of counted) console.log(`  ${crossing}  ${links.length}`);
}

const layerOf = (path: string) =>
	path.replace(/^(src\/lib\/components\/[^/]+)\/.*$/, '$1').replace(/^(src\/lib\/server\/[^/]+)\/.*$/, '$1');

function printMap(tree: ModuleTree, modules: PassThroughModule[]) {
	const removable = modules.filter((module) => !module.retained);
	console.log(JSON.stringify(size(tree)));
	console.log(`pass-through modules: ${modules.length}, removable: ${removable.length}`);
	const reasons = Map.groupBy(modules, (module) => module.retained ?? 'removable');
	for (const [reason, group] of reasons) console.log(`  ${reason}: ${group.length}`);
	printBoundaries(tree);
	console.log('\nremovable by layer (modules, links saved, importing files to edit)');
	const layers = [...Map.groupBy(removable, (module) => layerOf(module.path))]
		.map(([layer, group]) => ({
			layer,
			modules: group.length,
			saved: group.reduce((total, module) => total + module.linksWith - module.linksWithout, 0),
			edits: group.reduce((total, module) => total + module.importers, 0),
		}))
		.toSorted((a, b) => b.saved - a.saved || a.layer.localeCompare(b.layer));
	for (const { layer, modules: count, saved, edits } of layers) console.log(`  ${layer}  ${count}  ${saved}  ${edits}`);
	console.log('\nremovable modules (importers, sources, links with -> without)');
	for (const module of removable)
		console.log(
			`  ${module.path}  ${module.importers}  ${module.sources}  ${module.linksWith} -> ${module.linksWithout}`,
		);
}

function collapse(tree: ModuleTree, prefix: string): ModuleTree {
	let next = tree;
	const paths = passThroughModules(tree.graph)
		.filter((module) => !module.retained && module.path.startsWith(prefix))
		.map((module) => module.path);
	for (const path of paths) {
		const still = passThroughModules(next.graph).find((module) => module.path === path);
		if (still && !still.retained) next = withoutPassThrough(next, path);
	}
	return next;
}

const [command = 'map', prefix = ''] = process.argv.slice(2).filter((argument) => !argument.startsWith('--'));
const tree = readTree(readTexts());
if (command === 'map') printMap(tree, passThroughModules(tree.graph));
else if (command === 'collapse' && prefix) {
	const after = collapse(tree, prefix);
	const changed = [...after.texts].filter(([path, text]) => tree.texts.get(path) !== text);
	const removed = [...tree.texts.keys()].filter((path) => !after.texts.has(path));
	console.log(JSON.stringify({ before: size(tree), after: size(after) }));
	console.log(`removed ${removed.length} modules, edited ${changed.length} files`);
	const differences = changedBindings(tree, after);
	console.log(`changed bindings: ${differences.length}`);
	for (const difference of differences) console.log(`  ${difference}`);
	if (process.argv.includes('--write') && differences.length === 0) {
		for (const path of removed) rmSync(join(ROOT, path));
		for (const [path, text] of changed) writeFileSync(join(ROOT, path), text);
	}
	if (differences.length > 0) process.exit(1);
} else {
	console.error('usage: layer-map.ts [map | collapse <path prefix> [--write]]');
	process.exit(2);
}
