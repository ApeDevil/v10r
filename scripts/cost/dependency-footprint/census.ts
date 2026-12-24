/**
 *   NODE_ENV=production bun run build
 *   node --experimental-strip-types scripts/cost/dependency-footprint/census.ts [--client <recorded.json>] [--together <a,b>] [--json <out.json>]
 *
 * Reads the finished build; what each column means and cannot show is in README.md beside this file.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';
import {
	type InstalledPackage,
	type PackageGraph,
	packagePathOf,
	reachablePackages,
	removablePackages,
} from './package-closure.ts';

const FUNCTIONS = '.vercel/output/functions';
const SERVER = '.svelte-kit/output/server';
const IMPORT_RUNS = 5;

interface Manifest {
	dependencies?: Record<string, string>;
	devDependencies?: Record<string, string>;
	optionalDependencies?: Record<string, string>;
}

interface Weight {
	raw: number;
	gzip: number;
}

function readManifest(path: string): Manifest {
	return JSON.parse(readFileSync(path, 'utf8'));
}

function installedGraph(): PackageGraph {
	const graph = new Map<string, InstalledPackage>();
	const visit = (folder: string) => {
		if (!existsSync(folder)) return;
		for (const entry of readdirSync(folder)) {
			if (entry.startsWith('.')) continue;
			const names = entry.startsWith('@') ? readdirSync(join(folder, entry)).map((n) => `${entry}/${n}`) : [entry];
			for (const name of names) {
				const path = `${folder}/${name}`;
				if (!existsSync(`${path}/package.json`)) continue;
				const manifest = readManifest(`${path}/package.json`);
				graph.set(path, {
					name,
					path,
					needs: Object.keys({ ...manifest.dependencies, ...manifest.optionalDependencies }),
				});
				visit(`${path}/node_modules`);
			}
		}
	};
	visit('node_modules');
	return graph;
}

function filesIn(folder: string): string[] {
	return readdirSync(folder, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => join(entry.parentPath, entry.name));
}

function realFunctions(folder = FUNCTIONS): string[] {
	return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
		if (!entry.isDirectory()) return [];
		const path = join(folder, entry.name);
		return entry.name.endsWith('.func') ? [path] : realFunctions(path);
	});
}

function tracedWeights(functions: readonly string[]): Map<string, Weight> {
	const weights = new Map<string, Weight>();
	for (const folder of functions) {
		for (const file of filesIn(folder)) {
			const path = packagePathOf(file) ?? '(app)';
			const content = readFileSync(file);
			const weight = weights.get(path) ?? { raw: 0, gzip: 0 };
			weight.raw += content.length;
			weight.gzip += gzipSync(content).length;
			weights.set(path, weight);
		}
	}
	return weights;
}

const STATIC_IMPORT = /(?:^|[;\n}])\s*(?:import|export)\s*(?:[\w$*\s{},]*?\bfrom\s*)?["']([^"']+)["']/g;
const DYNAMIC_IMPORT = /\bimport\(\s*["']([^"']+)["']\s*\)/g;

interface ServerUse {
	entries: number;
	specifiers: Map<string, Set<string>>;
	eagerEntries: Map<string, number>;
	atStartup: Set<string>;
}

function serverUse(direct: readonly string[]): ServerUse {
	const owner = (specifier: string) =>
		direct.find((name) => specifier === name || specifier.startsWith(`${name}/`)) ?? null;
	const specifiers = new Map<string, Set<string>>();
	const imports = new Map<string, string[]>();
	for (const file of filesIn(SERVER).filter((path) => path.endsWith('.js'))) {
		const code = readFileSync(file, 'utf8');
		const eager = [...code.matchAll(STATIC_IMPORT)].map((match) => match[1]);
		imports.set(
			resolve(file),
			eager.map((specifier) => (specifier.startsWith('.') ? resolve(dirname(file), specifier) : specifier)),
		);
		for (const specifier of [...eager, ...[...code.matchAll(DYNAMIC_IMPORT)].map((match) => match[1])]) {
			const name = owner(specifier);
			if (name) specifiers.set(name, (specifiers.get(name) ?? new Set()).add(specifier));
		}
	}
	const eagerPackages = (entry: string): Set<string> => {
		const seen = new Set<string>();
		const found = new Set<string>();
		const pending = [entry];
		while (pending.length > 0) {
			const next = pending.pop() as string;
			if (seen.has(next)) continue;
			seen.add(next);
			const name = owner(next);
			if (name) found.add(name);
			pending.push(...(imports.get(next) ?? []));
		}
		return found;
	};
	const entries = [...imports.keys()].filter((path) => path.includes('/server/entries/'));
	const eagerEntries = new Map<string, number>();
	for (const entry of entries)
		for (const name of eagerPackages(entry)) eagerEntries.set(name, (eagerEntries.get(name) ?? 0) + 1);
	return {
		entries: entries.length,
		specifiers,
		eagerEntries,
		atStartup: eagerPackages(resolve(SERVER, 'entries/hooks.server.js')),
	};
}

function median(values: number[]): number {
	return values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
}

function importMilliseconds(specifiers: readonly string[]): number | null {
	const code = `const s=performance.now();await Promise.all(${JSON.stringify(specifiers)}.map((x)=>import(x)));process.stdout.write(String(performance.now()-s));process.exit(0)`;
	const runs: number[] = [];
	for (let run = 0; run < IMPORT_RUNS; run++) {
		const child = spawnSync('node', ['--input-type=module', '-e', code], { encoding: 'utf8' });
		if (child.status !== 0) return null;
		runs.push(Number(child.stdout));
	}
	return median(runs);
}

const { values: options } = parseArgs({
	options: { client: { type: 'string' }, together: { type: 'string' }, json: { type: 'string' } },
});
const manifest = readManifest('package.json');
const direct = Object.keys(manifest.dependencies ?? {});
const roots = [...direct, ...Object.keys(manifest.devDependencies ?? {})];
const graph = installedGraph();
const functions = realFunctions();
const traced = tracedWeights(functions);
const use = serverUse(direct);
const client: { clientGzip: number; packages: Record<string, { rendered: number; gzipEstimate: number }> } | null =
	options.client ? JSON.parse(readFileSync(options.client, 'utf8')) : null;

const sum = (paths: Iterable<string>, read: (path: string) => number) =>
	[...paths].reduce((total, path) => total + read(path), 0);

const footprint = (names: readonly string[]) => {
	const removable = removablePackages(graph, roots, names);
	return {
		removablePackages: removable.size,
		installedBytes: sum(removable, (path) =>
			filesIn(path)
				.filter((file) => packagePathOf(file) === path)
				.reduce((total, file) => total + statSync(file).size, 0),
		),
		functionBytes: sum(removable, (path) => traced.get(path)?.raw ?? 0),
		functionGzipBytes: sum(removable, (path) => traced.get(path)?.gzip ?? 0),
		clientGzipBytes: Math.round(sum(removable, (path) => client?.packages[path]?.gzipEstimate ?? 0)),
	};
};

const together = options.together?.split(',') ?? [];

const rows = direct
	.map((name) => {
		const specifiers = [...(use.specifiers.get(name) ?? [])];
		return {
			name,
			...footprint([name]),
			eagerServerEntries: use.eagerEntries.get(name) ?? 0,
			atStartup: use.atStartup.has(name),
			importMs: specifiers.length > 0 ? importMilliseconds(specifiers) : null,
		};
	})
	.sort((a, b) => b.functionGzipBytes + b.clientGzipBytes - (a.functionGzipBytes + a.clientGzipBytes));

const reached = reachablePackages(graph, roots);
const report = {
	node: process.version,
	functions: functions.length,
	functionBytes: sum(traced.keys(), (path) => traced.get(path)?.raw ?? 0),
	functionGzipBytes: sum(traced.keys(), (path) => traced.get(path)?.gzip ?? 0),
	appFunctionBytes: traced.get('(app)')?.raw ?? 0,
	unattributedBytes: sum(
		[...traced.keys()].filter((path) => path !== '(app)' && !reached.has(path)),
		(path) => traced.get(path)?.raw ?? 0,
	),
	clientGzipBytes: client?.clientGzip ?? null,
	serverEntries: use.entries,
	importRuns: IMPORT_RUNS,
	together: together.length > 0 ? { names: together, ...footprint(together) } : null,
	rows,
};

if (options.json) writeFileSync(options.json, `${JSON.stringify(report, null, '\t')}\n`);
const kb = (bytes: number) => (bytes / 1024).toFixed(1);
const { rows: _rows, ...totals } = report;
console.log(JSON.stringify(totals));
console.log(
	'| Direct dependency | Packages | Installed KB | Functions KB (gzip) | Browser KB gzip (est.) | Eager in entries | Startup | Import ms |',
);
console.log('|---|--:|--:|--:|--:|--:|:-:|--:|');
for (const row of rows)
	console.log(
		`| \`${row.name}\` | ${row.removablePackages} | ${kb(row.installedBytes)} | ${kb(row.functionBytes)} (${kb(row.functionGzipBytes)}) | ${client ? kb(row.clientGzipBytes) : 'n/a'} | ${row.eagerServerEntries} | ${row.atStartup ? 'yes' : ''} | ${row.importMs?.toFixed(0) ?? ''} |`,
	);
