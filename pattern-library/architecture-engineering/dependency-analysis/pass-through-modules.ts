import { posix } from 'node:path';
import {
	exportOrigins,
	type ImportGraph,
	type ImportSite,
	importSites,
	type LinkedName,
	type ModuleTree,
	readModule,
} from './module-graph.ts';

export type RetentionReason =
	| 'framework entry'
	| 'server domain boundary'
	| 'wraps a package or generated module'
	| 'loaded dynamically or named by string'
	| 'imported as a namespace'
	| 'folds more links than it costs';

export interface PassThroughModule {
	path: string;
	sources: number;
	importers: number;
	linksWith: number;
	linksWithout: number;
	retained: RetentionReason | null;
}

const FRAMEWORK_ENTRY = /(^|\/)\+[^/]+$|(^|\/)service-worker\//;

const SERVER_DOMAIN_BARREL = /^src\/lib\/server\/(showcases\/)?[^/]+\/index\.ts$/;

interface RelayedName extends LinkedName {
	target: string;
}

function relayedNames(graph: ImportGraph, path: string): Map<string, RelayedName> {
	const relayed = new Map<string, RelayedName>();
	const links = graph.get(path)?.links ?? [];
	for (const link of links.filter((candidate) => candidate.star && candidate.target))
		for (const [name, origin] of exportOrigins(graph, link.target ?? ''))
			if (name !== 'default' && !relayed.has(name))
				relayed.set(name, {
					source: name,
					local: name,
					typeOnly: origin.typeOnly || link.typeOnly,
					target: link.target ?? '',
				});
	for (const link of links)
		for (const name of link.names) if (link.target) relayed.set(name.local, { ...name, target: link.target });
	return relayed;
}

function usedSources(site: ImportSite, relayed: ReadonlyMap<string, RelayedName>): Set<string> {
	const names = site.link.star ? [...relayed.keys()] : site.link.names.map((name) => name.source);
	return new Set(names.flatMap((name) => relayed.get(name)?.target ?? []));
}

const isPassThrough = (graph: ImportGraph, path: string) => {
	const shape = graph.get(path);
	return !!shape && shape.ownStatements === 0 && shape.links.some((link) => link.form === 're-export');
};

export function passThroughModules(graph: ImportGraph): PassThroughModule[] {
	const sites = importSites(graph);
	return [...graph.keys()]
		.filter((path) => isPassThrough(graph, path))
		.map((path) => {
			const shape = graph.get(path);
			const links = shape?.links ?? [];
			const importing = sites.get(path) ?? [];
			const relayed = relayedNames(graph, path);
			const pairs = new Set(
				importing.flatMap((site) => [...usedSources(site, relayed)].map((target) => `${site.importer}>${target}`)),
			);
			const importers = new Set(importing.map((site) => site.importer)).size;
			const sources = new Set(links.map((link) => link.specifier)).size;
			const linksWith = importers + sources;
			let retained: RetentionReason | null = null;
			if (FRAMEWORK_ENTRY.test(path)) retained = 'framework entry';
			else if (links.some((link) => !link.target)) retained = 'wraps a package or generated module';
			else if (SERVER_DOMAIN_BARREL.test(path)) retained = 'server domain boundary';
			else if (importing.some(({ link }) => link.form === 'dynamic' || link.form === 'named-by-string'))
				retained = 'loaded dynamically or named by string';
			else if (importing.some(({ link }) => link.namespace) || links.some((link) => link.namespace))
				retained = 'imported as a namespace';
			else if (pairs.size >= linksWith) retained = 'folds more links than it costs';
			return { path, sources, importers, linksWith, linksWithout: pairs.size, retained };
		})
		.sort(
			(a, b) =>
				a.importers - b.importers ||
				b.linksWith - b.linksWithout - (a.linksWith - a.linksWithout) ||
				a.path.localeCompare(b.path),
		);
}

function specifierTo(importer: string, target: string, replaced: string): string {
	if (replaced.startsWith('#lib/') && target.startsWith('src/lib/')) return `#lib/${target.slice('src/lib/'.length)}`;
	const path = posix.relative(posix.dirname(importer), target);
	return path.startsWith('.') ? path : `./${path}`;
}

const printName = ({ source, local, typeOnly }: LinkedName) =>
	`${typeOnly ? 'type ' : ''}${source === local ? source : `${source} as ${local}`}`;

function printLink(form: 'import' | 'export', names: LinkedName[], specifier: string): string {
	const typeOnly = names.every((name) => name.typeOnly);
	const listed = names.map((name) => printName(typeOnly ? { ...name, typeOnly: false } : name)).join(', ');
	const only = names.length === 1 ? names[0] : null;
	if (form === 'import' && only?.source === 'default')
		return `import ${typeOnly ? 'type ' : ''}${only.local} from '${specifier}';`;
	return `${form} ${typeOnly ? 'type ' : ''}{ ${listed} } from '${specifier}';`;
}

function redirected(site: ImportSite, relayed: ReadonlyMap<string, RelayedName>): string {
	const { importer, link } = site;
	const names = link.star
		? [...relayed.keys()]
				.filter((name) => name !== 'default')
				.map((name) => ({ source: name, local: name, typeOnly: link.typeOnly }))
		: link.names;
	const bySource = new Map<string, LinkedName[]>();
	for (const name of names) {
		const relay = relayed.get(name.source);
		if (!relay) throw new Error(`${importer} takes ${name.source}, which ${link.specifier} does not export`);
		const forwarded = { source: relay.source, local: name.local, typeOnly: name.typeOnly || relay.typeOnly };
		bySource.set(relay.target, [...(bySource.get(relay.target) ?? []), forwarded]);
	}
	return [...bySource]
		.map(([target, forwarded]) =>
			printLink(link.form === 'import' ? 'import' : 'export', forwarded, specifierTo(importer, target, link.specifier)),
		)
		.join('\n');
}

export function withoutPassThrough(tree: ModuleTree, path: string): ModuleTree {
	const candidate = passThroughModules(tree.graph).find((module) => module.path === path);
	if (!candidate) throw new Error(`${path} declares something of its own`);
	if (candidate.retained) throw new Error(`${path} is retained: ${candidate.retained}`);
	const relayed = relayedNames(tree.graph, path);
	const texts = new Map(tree.texts);
	const graph = new Map(tree.graph);
	texts.delete(path);
	graph.delete(path);
	const sites = (importSites(tree.graph).get(path) ?? []).toSorted((a, b) => b.link.start - a.link.start);
	for (const site of sites) {
		const text = texts.get(site.importer) ?? '';
		texts.set(site.importer, text.slice(0, site.link.start) + redirected(site, relayed) + text.slice(site.link.end));
	}
	for (const importer of new Set(sites.map((site) => site.importer)))
		graph.set(importer, readModule(importer, texts.get(importer) ?? '', texts));
	return { texts, graph };
}

function bindings(graph: ImportGraph): Map<string, string> {
	const origins = new Map<string, Map<string, string>>();
	const originOf = (path: string, name: string) => {
		let known = origins.get(path);
		if (!known) {
			known = new Map(
				[...exportOrigins(graph, path)].map(([key, { path: file, name: own }]) => [key, `${file}#${own}`]),
			);
			origins.set(path, known);
		}
		return known.get(name) ?? `${path}#${name} (unresolved)`;
	};
	const bound = new Map<string, string>();
	for (const [importer, shape] of graph) {
		for (const link of shape.links)
			if (link.target && link.form === 'import')
				for (const name of link.names) bound.set(`${importer} binds ${name.local}`, originOf(link.target, name.source));
		for (const name of exportOrigins(graph, importer).keys())
			bound.set(`${importer} exports ${name}`, originOf(importer, name));
	}
	return bound;
}

export function changedBindings(before: ModuleTree, after: ModuleTree): string[] {
	const old = bindings(before.graph);
	const now = bindings(after.graph);
	const removed = new Set([...before.graph.keys()].filter((path) => !after.graph.has(path)));
	const ownerOf = (name: string) => name.slice(0, name.search(/ (binds|exports) /));
	return [...new Set([...old.keys(), ...now.keys()])]
		.filter((name) => !removed.has(ownerOf(name)) && old.get(name) !== now.get(name))
		.map((name) => `${name}: ${old.get(name) ?? 'absent'} -> ${now.get(name) ?? 'absent'}`)
		.sort();
}
