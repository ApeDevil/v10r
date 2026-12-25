import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, normalize, relative, resolve } from 'node:path';

const ROOT = resolve(import.meta.dir, '../../..');
const GROUP = process.argv[2] ?? 'foundations';
const RESOLUTIONS = ['', '.ts', '.svelte', '.js', '/index.ts'];
const IMPORT = /(?:^|\n)\s*(?:import|export)\s+(type\s+)?(?:[^'"`;]*?\sfrom\s+)?['"]([^'"\n]+)['"]/g;

interface CitedRecord {
	id: string;
	tier: string;
	category: string;
	code?: { path: string }[];
}

interface CarryAlong {
	id: string;
	tier: string;
	reviewed: string;
	cited_files: number;
	uncited_files: number;
	kit_modules: string[];
	messages: boolean;
	packages: string[];
	trial: string;
}

const TRIALS = new Map([
	['app-shell-layout', 'own trial and retest'],
	['middleware-hook-chain', 'own trial and retest'],
	['component-system', 'own trial and retest'],
	['file-uploads', 'own trial and retest'],
	['locale-routing', 'own trial and retest'],
	['visitor-style-resolution', 'own trial and retest'],
	['responsive-sidebar', 'in part, inside app-shell-layout'],
	['design-tokens', 'in part, inside component-system'],
	['schema-type-inference', 'own trial and retest, shared with queries-mutations-split'],
	['queries-mutations-split', 'own trial and retest, shared with schema-type-inference'],
	['object-storage-adapter', 'own trial and retest'],
	['temporal-data-modeling', 'own trial and retest'],
	['polyglot-freshness', 'own trial and retest'],
	['neo4j-connection', 'own trial and retest'],
	['hierarchical-cache', 'own trial and retest, shared with stale-while-revalidate and singleflight'],
	['stale-while-revalidate', 'own trial and retest, shared with hierarchical-cache and singleflight'],
	['singleflight', 'own trial and retest, shared with hierarchical-cache and stale-while-revalidate'],
	['bounded-work-coalescing', 'own trial and retest'],
	['resilience-policy', 'own trial and retest, shared with deadline-propagation'],
	['deadline-propagation', 'own trial and retest, shared with resilience-policy'],
	['critical-path-deferred-tail', 'own trial and retest, shared with latency-tracing'],
	['latency-tracing', 'own trial and retest, shared with critical-path-deferred-tail'],
	['main-thread-budget', 'own trial and retest, shared with idle-work'],
	['idle-work', 'own trial and retest, shared with main-thread-budget'],
	['heavy-dependency-quarantine', 'own trial and retest, shared with performance-budget-ratchet'],
	['performance-budget-ratchet', 'own trial and retest, shared with heavy-dependency-quarantine'],
	['provenance-record', 'own trial and retest'],
	['versioned-document-session', 'own trial and retest'],
	['derivation-key', 'own trial and retest'],
	['durable-step-execution', 'own trial and retest'],
	['reproducible-artifact-build', 'own trial and retest'],
	['asset-rights-manifest', 'own trial and retest'],
	['source-of-truth-gate', 'in part, inside asset-rights-manifest and reproducible-artifact-build'],
]);

const isFile = (path: string) => statSync(join(ROOT, path), { throwIfNoEntry: false })?.isFile() ?? false;
const isSource = (path: string) => /\.(?:ts|svelte)$/.test(path) && !path.includes('.test.');

function sourcesUnder(path: string): string[] {
	if (isFile(path)) return [path];
	return readdirSync(join(ROOT, path), { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile() && isSource(entry.name))
		.map((entry) => relative(ROOT, join(entry.parentPath, entry.name)));
}

function repositoryPath(specifier: string, importer: string): string | null {
	const base = specifier.startsWith('#lib/')
		? `src/lib/${specifier.slice(5)}`
		: specifier.startsWith('#patterns/')
			? `pattern-library/${specifier.slice(10)}`
			: specifier.startsWith('#mcp/')
				? `mcp/${specifier.slice(5)}`
				: specifier.startsWith('.')
					? normalize(join(dirname(importer), specifier))
					: null;
	if (base === null) return null;
	const bare = base.split('?')[0];
	return RESOLUTIONS.map((ending) => bare + ending).find(isFile) ?? bare;
}

const packageOf = (specifier: string) =>
	specifier
		.split('/')
		.slice(0, specifier.startsWith('@') ? 2 : 1)
		.join('/');

function carryAlong(record: CitedRecord, reviewed: string): CarryAlong {
	const cited = new Set((record.code ?? []).flatMap(({ path }) => sourcesUnder(path)));
	const reached = new Set(cited);
	const queue = [...cited].filter(isSource);
	const kitModules = new Set<string>();
	const packages = new Set<string>();
	let messages = false;
	for (let file = queue.pop(); file; file = queue.pop()) {
		for (const [, typeOnly, specifier] of readFileSync(join(ROOT, file), 'utf8').matchAll(IMPORT)) {
			if (typeOnly) continue;
			const path = repositoryPath(specifier, file);
			if (path === null) {
				if (specifier.startsWith('$')) kitModules.add(specifier);
				else if (!specifier.startsWith('node:')) packages.add(packageOf(specifier));
			} else if (path.startsWith('src/lib/paraglide/')) messages = true;
			else if (!reached.has(path)) {
				reached.add(path);
				if (isFile(path) && isSource(path)) queue.push(path);
			}
		}
	}
	return {
		id: record.id,
		tier: record.tier,
		reviewed,
		cited_files: cited.size,
		uncited_files: reached.size - cited.size,
		kit_modules: [...kitModules].sort(),
		messages,
		packages: [...packages].sort(),
		trial: TRIALS.get(record.id) ?? 'none',
	};
}

const read = <T>(path: string) => JSON.parse(readFileSync(join(ROOT, path), 'utf8')) as T;
const library = read<{ categories: { id: string; group: string }[]; patterns: CitedRecord[] }>(
	'pattern-library/registry.json',
);
const ledger = new Map(
	read<{ records: { id: string; adoption: { method: string } }[] }>('pattern-library/review/ledger.json').records.map(
		(row) => [row.id, row.adoption.method],
	),
);
const categories = new Set(library.categories.filter(({ group }) => group === GROUP).map(({ id }) => id));
const rows = library.patterns
	.filter(({ category }) => categories.has(category))
	.map((record) => carryAlong(record, ledger.get(record.id) ?? 'none'))
	.sort((one, other) => other.uncited_files - one.uncited_files || one.id.localeCompare(other.id));

console.log(JSON.stringify(rows, null, '\t'));
