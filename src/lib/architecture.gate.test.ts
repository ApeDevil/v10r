/**
 * ARCHITECTURE GATE.
 *
 * CLAUDE.md and docs/codebase-organization.md declare four invariants for the server
 * tree and one layer order for components.
 *
 * A rule that only a human re-reading Markdown can check is not an invariant, it is a
 * hope. This file is the executable form.
 *
 * RATCHET, NOT A CLIFF. Each rule carries the violations that existed when it was
 * written. A NEW violation fails; so does a STALE allowance — an entry that no longer
 * corresponds to a real violation must be deleted. The lists can therefore only
 * shrink. docs/system-abstraction.md states how long each one is, and is compared below.
 *
 * When a move makes an entry obsolete, delete the line. Never add one to make the
 * suite pass without saying why in the commit.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const SERVER_ROOT = join(ROOT, 'src/lib/server');
const COMPONENT_ROOT = join(ROOT, 'src/lib/components');

/**
 * Static import edges only. `import()` expressions are included because several
 * domains lazy-load siblings, and a cycle through a dynamic import is still a cycle.
 */
const IMPORT_RE = /(?:^|\n)\s*(?:import|export)\s[^;]*?from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)/g;

interface Edge {
	/** Repo-relative path of the importing file. */
	from: string;
	/** Repo-relative path the specifier resolves to, extension-less. */
	to: string;
	specifier: string;
	/** The whole matched import statement, so clause-level checks need no re-read. */
	statement: string;
}

function sourceFiles(dir: string, extensions: RegExp, out: string[] = []): string[] {
	for (const entry of readdirSync(dir)) {
		const path = join(dir, entry);
		if (statSync(path).isDirectory()) sourceFiles(path, extensions, out);
		else if (extensions.test(path) && !/\.test\.ts$/.test(path)) out.push(path);
	}
	return out;
}

/**
 * Resolve `#lib/…` and relative specifiers to repo-relative paths; null for packages.
 *
 * The result is extension-less and names a barrel by its directory, so `#lib/server/db/index.ts`
 * and `../db` are the same target. Specifiers carry their file extension since SvelteKit 3.
 */
function resolveSpecifier(fromFile: string, specifier: string): string | null {
	let path: string;
	if (specifier.startsWith('#lib/')) path = relative(ROOT, join(ROOT, 'src/lib', specifier.slice('#lib/'.length)));
	else if (specifier.startsWith('.')) path = relative(ROOT, resolve(dirname(fromFile), specifier));
	else return null;
	return path.replace(/\.(ts|js)$/, '').replace(/\/index$/, '');
}

/** The edges one file's source declares; `file` is absolute, as the resolver needs it. */
function edgesFromSource(file: string, source: string): Edge[] {
	const edges: Edge[] = [];
	for (const match of source.matchAll(IMPORT_RE)) {
		const specifier = match[1] ?? match[2];
		if (!specifier) continue;
		const to = resolveSpecifier(file, specifier);
		edges.push({ from: relative(ROOT, file), to: to ?? '', specifier, statement: match[0].trim() });
	}
	return edges;
}

function edgesIn(root: string, extensions: RegExp): Edge[] {
	return sourceFiles(root, extensions).flatMap((file) => edgesFromSource(file, readFileSync(file, 'utf8')));
}

/**
 * Compare found violations against the recorded allowance. Fails on anything new AND
 * on anything recorded that has since been fixed — the second half is what forces the
 * list to shrink instead of accumulating.
 */
function expectRatchet(found: string[], allowed: readonly string[], rule: string) {
	const foundSet = new Set(found);
	const introduced = found.filter((v) => !allowed.includes(v)).sort();
	const fixed = allowed.filter((v) => !foundSet.has(v)).sort();

	expect(introduced, `${rule}: new violation(s) — fix them, do not append to the allowance`).toEqual([]);
	expect(fixed, `${rule}: allowance is stale — delete these lines, they no longer violate`).toEqual([]);
}

/**
 * `showcases/` is a container, not a domain: each showcase under it is its own unit with
 * its own barrel, so `showcases/cycle` and `showcases/cache` are as separate as `blog` and
 * `auth`. Collapsing them to one node would hide edges between unrelated demos.
 */
function serverDomain(repoPath: string): string {
	// The extension is stripped first so a file is named the same whether it is the importer
	// (`shiki.ts`) or the target (`shiki`, as the resolver returns it). Without this a
	// root-level module is two different nodes and cycles through it are invisible to the
	// SCC check.
	const segments = repoPath
		.replace(/^src\/lib\/server\//, '')
		.replace(/\.ts$/, '')
		.split('/');
	if (segments[0] === 'showcases' && segments.length > 1) return `showcases/${segments[1]}`;
	return segments[0];
}

/**
 * Cross-domain edges that reach past the target's barrel. Exclusions are explained at
 * invariant 3 below.
 */
function deepCrossDomainImports(edges: readonly Edge[]): string[] {
	const violations: string[] = [];
	for (const edge of edges) {
		if (!edge.to.startsWith('src/lib/server/')) continue;
		const from = serverDomain(edge.from);
		const to = serverDomain(edge.to);
		if (from === to || from === 'db' || to === 'db' || to === 'http') continue;
		const withinTarget = edge.to.replace(`src/lib/server/${to}`, '').replace(/^\//, '');
		if (withinTarget === '' || withinTarget === 'index') continue;
		if (withinTarget === 'config' || withinTarget.endsWith('-config')) continue;
		violations.push(`${edge.from} -> ${to}/${withinTarget}`);
	}
	return violations;
}

/** Domains in a mutually-recursive cluster (a strongly-connected component of two or more), sorted. */
function cyclicDomains(edges: readonly Edge[]): string[] {
	const graph = new Map<string, Set<string>>();
	for (const edge of edges) {
		if (!edge.to.startsWith('src/lib/server/')) continue;
		const from = serverDomain(edge.from);
		const to = serverDomain(edge.to);
		if (from === to) continue;
		if (!graph.has(from)) graph.set(from, new Set());
		graph.get(from)?.add(to);
	}

	let counter = 0;
	const index = new Map<string, number>();
	const lowlink = new Map<string, number>();
	const onStack = new Set<string>();
	const stack: string[] = [];
	const components: string[][] = [];

	const visit = (node: string) => {
		index.set(node, counter);
		lowlink.set(node, counter);
		counter += 1;
		stack.push(node);
		onStack.add(node);
		for (const next of graph.get(node) ?? []) {
			if (!index.has(next)) {
				visit(next);
				lowlink.set(node, Math.min(lowlink.get(node) ?? 0, lowlink.get(next) ?? 0));
			} else if (onStack.has(next)) {
				lowlink.set(node, Math.min(lowlink.get(node) ?? 0, index.get(next) ?? 0));
			}
		}
		if (lowlink.get(node) === index.get(node)) {
			const component: string[] = [];
			let popped: string | undefined;
			do {
				popped = stack.pop();
				if (popped === undefined) break;
				onStack.delete(popped);
				component.push(popped);
			} while (popped !== node);
			if (component.length > 1) components.push(component.sort());
		}
	};

	const nodes = new Set([...graph.keys(), ...[...graph.values()].flatMap((set) => [...set])]);
	for (const node of nodes) if (!index.has(node)) visit(node);

	return components.flat().sort();
}

const FRAMEWORK_MODULE = /^(@sveltejs\/kit(\/|$)|\$app\/)/;

/** Framework imports outside the three adapter shapes, as `file -> specifier`. */
function frameworkImports(edges: readonly Edge[]): string[] {
	const violations: string[] = [];
	for (const edge of edges) {
		if (!FRAMEWORK_MODULE.test(edge.specifier)) continue;
		if (ENV_MODULE.test(edge.specifier)) continue;
		if (edge.from.startsWith('src/lib/server/http/')) continue;
		if (/\.(hook|adapter)\.ts$/.test(edge.from)) continue;
		if (edge.specifier === '$app/env') {
			const named = (edge.statement.match(/import\s+(?:type\s+)?\{([^}]*)\}/)?.[1] ?? '')
				.split(',')
				.map((n) =>
					n
						.trim()
						.split(/\s+as\s+/)[0]
						.trim(),
				)
				.filter(Boolean);
			if (named.length > 0 && named.every((n) => n === 'dev' || n === 'building')) continue;
		}
		violations.push(`${edge.from} -> ${edge.specifier}`);
	}
	return violations;
}

const serverEdges = edgesIn(SERVER_ROOT, /\.ts$/);

describe('server domain boundaries', () => {
	/**
	 * Invariant 1 — domain modules are framework-free.
	 *
	 * The allowance is mechanical rather than a list of filenames, because a hand-kept
	 * filename list is exactly what went stale before. The system has three adapter
	 * shapes and each announces itself by location or name:
	 *
	 *   server/http/**    the HTTP toolkit every route adapter shares
	 *   *.hook.ts         a SvelteKit `Handle` composed into hooks.server.ts
	 *   *.adapter.ts      a domain-local adapter onto one transport (e.g. mcp/http.adapter.ts)
	 *
	 * The `dev`/`building` flags are build-time constants, not framework coupling, so
	 * importing those alone stays inside the rule. Environment variables (`$app/env/private`,
	 * `$app/env/public`) are a separate axis, ratcheted below.
	 */
	it('domain modules import no SvelteKit or $app surface', () => {
		expect(serverEdges.length).toBeGreaterThan(1000);
		expectRatchet(frameworkImports(serverEdges), KNOWN_FRAMEWORK_IMPORTS, 'invariant 1 (framework-free domains)');
	});

	/**
	 * Environment coupling — a second axis, deliberately separate from invariant 1.
	 *
	 * `$app/env/private` is as much a SvelteKit virtual module as the rest of `$app/*`: it does not resolve under
	 * bare Bun, so a module importing it cannot be reached by the standalone ingest scripts
	 * or the stdio MCP server. But it is not TRANSPORT coupling — reading a secret does not
	 * tie a function to one caller shape the way `redirect()` does — so folding it into
	 * invariant 1 would force ~30 modules to thread config through every call site for a
	 * problem they do not have.
	 *
	 * It gets its own ratchet instead: the count is recorded rather than argued about, and
	 * it can only shrink. `KNOWN_FRAMEWORK_IMPORTS` stays empty.
	 */
	it('environment reads stay inside the recorded set', () => {
		const violations: string[] = [];
		for (const edge of serverEdges) {
			if (!ENV_MODULE.test(edge.specifier)) continue;
			if (edge.from.startsWith('src/lib/server/http/')) continue;
			if (/\.(hook|adapter)\.ts$/.test(edge.from)) continue;
			violations.push(`${edge.from} -> ${edge.specifier}`);
		}
		expectRatchet([...new Set(violations)].sort(), KNOWN_ENV_IMPORTS, 'environment coupling');
	});

	/**
	 * Invariant 3 — cross-domain access goes through the target's `index.ts`.
	 *
	 * `db/` is the shared sink and `http/` is the adapter kit; both are reached by
	 * file, so neither counts as a cross-domain deep import.
	 *
	 * A domain's POLICY LEAF — `config.ts`, or a `*-config.ts` like
	 * `retrieval-shared/embed-config` — is reached by file for the same reason. Routing a
	 * constant through the owning barrel would drag that domain's whole implementation
	 * graph in behind it: `imagemeta` reading `ai`'s token ceiling would construct the
	 * provider registry, and `jobs` reading a backoff factor would pull the outbox. The
	 * leaf exists precisely so callers can take the policy without the machinery — the
	 * same reason `auth/admin-ids` is deep-imported on purpose.
	 */
	it('cross-domain imports resolve to the target barrel', () => {
		expectRatchet(
			deepCrossDomainImports(serverEdges),
			KNOWN_DEEP_CROSS_DOMAIN_IMPORTS,
			'invariant 3 (barrel-only cross-domain)',
		);
	});

	/**
	 * Invariant 4 — `db/` is the sink; everything flows toward it and nothing back out.
	 *
	 * One thing sits beneath the sink: `errors/`, the base class every domain's errors
	 * extend. `DbError` reaching it is not a flow back out — provided `errors/` imports
	 * nothing of its own, which the second assertion keeps true.
	 */
	it('db imports no sibling domain', () => {
		const violations: string[] = [];
		for (const edge of serverEdges) {
			if (!edge.from.startsWith('src/lib/server/db/')) continue;
			if (!edge.to.startsWith('src/lib/server/')) continue;
			const to = serverDomain(edge.to);
			if (to === 'db' || to === 'errors') continue;
			violations.push(`${edge.from} -> ${to}`);
		}
		expectRatchet(violations, KNOWN_DB_UPWARD_IMPORTS, 'invariant 4 (db is the sink)');
	});

	it('errors/ stays beneath the sink', () => {
		const reaching = serverEdges
			.filter((edge) => edge.from.startsWith('src/lib/server/errors/') && edge.to.startsWith('src/lib/server/'))
			.map((edge) => `${edge.from} -> ${edge.specifier}`);
		expect(reaching, 'errors/ is the floor db/ stands on; it may import nothing from the server tree').toEqual([]);
	});

	/**
	 * Invariant 2 — the domain graph is acyclic.
	 *
	 * Reported as strongly-connected components rather than as cycle paths: the same
	 * few back-edges generate dozens of paths, so a path list churns on every edit
	 * while the component membership is stable and actually names the problem.
	 */
	it('domain graph has no growing mutually-recursive cluster', () => {
		expectRatchet(cyclicDomains(serverEdges), KNOWN_CYCLIC_DOMAINS, 'invariant 2 (acyclic domain graph)');
	});
});

/**
 * PLANTED VIOLATIONS. A gate run on a clean tree passes whether its scanner works or not:
 * with dynamic imports or re-exports dropped from `IMPORT_RE`, every ratchet above still
 * held (docs/blueprint/code-garden/research.md, E7). These fixtures feed the same parser
 * and rules a file that is never written to disk, so each edge shape the rules depend on
 * is asserted to be seen, and a shape that is not an edge is asserted to be ignored.
 */
describe('payment provider isolation', () => {
	const PAYMENT_PROVIDER_SDK = /^stripe(\/|$)/;
	const PAYMENT_PROVIDER_ADAPTER = /^src\/lib\/server\/payments\/[^/]+\.adapter\.ts$/;

	it('only a payments adapter imports a payment provider SDK', () => {
		const importers = edgesIn(join(ROOT, 'src'), /\.(ts|js|svelte)$/)
			.filter((edge) => PAYMENT_PROVIDER_SDK.test(edge.specifier))
			.map((edge) => edge.from)
			.filter((file) => !PAYMENT_PROVIDER_ADAPTER.test(file));
		expect(importers).toEqual([]);
	});

	it('catches a planted SDK import in the payment core', () => {
		const planted = edgesFromSource(
			join(SERVER_ROOT, 'payments/contribution.ts'),
			"import Stripe from 'stripe';\nconst sdk = await import('stripe/lib/stripe.js');",
		).filter((edge) => PAYMENT_PROVIDER_SDK.test(edge.specifier));
		expect(planted.map((edge) => edge.from)).toEqual([
			'src/lib/server/payments/contribution.ts',
			'src/lib/server/payments/contribution.ts',
		]);
		expect(PAYMENT_PROVIDER_ADAPTER.test('src/lib/server/payments/stripe.adapter.ts')).toBe(true);
		expect(PAYMENT_PROVIDER_ADAPTER.test('src/lib/server/payments/contribution.ts')).toBe(false);
	});
});

describe('planted violations', () => {
	const planted = (path: string, lines: string[]) => edgesFromSource(join(SERVER_ROOT, path), lines.join('\n'));

	const EVERY_SHAPE = [
		"import { a } from './local.ts';",
		"import type { B } from '#lib/server/blog/types.ts';",
		'import {',
		'\tc,',
		'\td,',
		"} from '#lib/server/admin/audit.ts';",
		"export { e } from '#lib/server/blog/queries.ts';",
		"export * from '../store/image.ts';",
		"const lazy = await import('#lib/server/retrieval/ingest.ts');",
	];

	it('sees static imports, type imports, multi-line imports, re-exports and dynamic imports', () => {
		expect(planted('ai/planted.ts', EVERY_SHAPE).map((edge) => edge.specifier)).toEqual([
			'./local.ts',
			'#lib/server/blog/types.ts',
			'#lib/server/admin/audit.ts',
			'#lib/server/blog/queries.ts',
			'../store/image.ts',
			'#lib/server/retrieval/ingest.ts',
		]);
	});

	it('ignores what is not an edge: a computed import() and a local export', () => {
		const edges = planted('ai/planted.ts', [
			"const name = './local.ts';",
			'const lazy = await import(name);',
			'export const value = 1;',
			'export function run() {}',
		]);
		expect(edges).toEqual([]);
	});

	it('reports a deep cross-domain edge whatever its shape, and spares barrels and policy leaves', () => {
		const edges = planted('ai/planted.ts', [
			...EVERY_SHAPE,
			"import { f } from '#lib/server/blog/index.ts';",
			"export { g } from '#lib/server/store';",
			"const policy = await import('#lib/server/abuse/config.ts');",
		]);
		expect(deepCrossDomainImports(edges)).toEqual([
			'src/lib/server/ai/planted.ts -> blog/types',
			'src/lib/server/ai/planted.ts -> admin/audit',
			'src/lib/server/ai/planted.ts -> blog/queries',
			'src/lib/server/ai/planted.ts -> store/image',
			'src/lib/server/ai/planted.ts -> retrieval/ingest',
		]);
	});

	it('reports a framework import from any SvelteKit entry point, and spares adapters and build flags', () => {
		const imports = [
			"import { redirect } from '@sveltejs/kit';",
			"import { sequence } from '@sveltejs/kit/hooks';",
			"import { getRequestEvent } from '$app/server';",
			"import { dev, building } from '$app/env';",
			"import { browser } from '$app/env';",
			"import kitten from '@sveltejs/kitten';",
		];
		expect(frameworkImports(planted('ai/planted.ts', imports))).toEqual([
			'src/lib/server/ai/planted.ts -> @sveltejs/kit',
			'src/lib/server/ai/planted.ts -> @sveltejs/kit/hooks',
			'src/lib/server/ai/planted.ts -> $app/server',
			'src/lib/server/ai/planted.ts -> $app/env',
		]);
		for (const adapter of ['http/planted.ts', 'ai/planted.hook.ts', 'ai/planted.adapter.ts']) {
			expect(frameworkImports(planted(adapter, imports))).toEqual([]);
		}
	});

	it('finds a cycle closed by a dynamic import', () => {
		const edges = [
			...planted('planted-a/run.ts', ["import { b } from '#lib/server/planted-b/index.ts';"]),
			...planted('planted-b/run.ts', ["const a = await import('#lib/server/planted-a/index.ts');"]),
		];
		expect(cyclicDomains(edges)).toEqual(['planted-a', 'planted-b']);
	});

	it('finds a cycle closed by a re-export', () => {
		const edges = [
			...planted('planted-a/run.ts', ["import { b } from '#lib/server/planted-b/index.ts';"]),
			...planted('planted-b/index.ts', ["export * from '../planted-a/index.ts';"]),
		];
		expect(cyclicDomains(edges)).toEqual(['planted-a', 'planted-b']);
	});

	it('finds no cycle in a one-way dependency', () => {
		const edges = planted('planted-a/run.ts', [
			"import { b } from '#lib/server/planted-b/index.ts';",
			"export * from '#lib/server/planted-b/index.ts';",
		]);
		expect(edges).toHaveLength(2);
		expect(cyclicDomains(edges)).toEqual([]);
	});
});

const EXCEPTION_TABLE = /^\| Rule \| Recorded exceptions \|\n\|[-|]+\|\n((?:\|.*\|\n)*)/gm;

const statedExceptions = (markdown: string) =>
	[...markdown.matchAll(EXCEPTION_TABLE)].flatMap(([, rows]) => rows.trimEnd().split('\n'));

const recordedExceptions = (allowances: Record<string, readonly string[]>) =>
	Object.entries(allowances).map(([rule, allowed]) => `| ${rule} | ${allowed.length} |`);

describe('recorded exception counts', () => {
	it('are stated in the system abstraction as this gate records them', () => {
		const markdown = readFileSync(join(ROOT, 'docs/system-abstraction.md'), 'utf8');
		expect(statedExceptions(markdown)).toEqual(recordedExceptions(KNOWN_EXCEPTIONS));
	});

	describe('in a planted document', () => {
		const allowances = { 'Rule one': ['a -> b', 'c -> d'], 'Rule two': [] };
		const table = (...rows: string[]) =>
			['Prose.', '', '| Rule | Recorded exceptions |', '|---|---|', ...rows, '', 'More prose.', ''].join('\n');
		const agreed = ['| Rule one | 2 |', '| Rule two | 0 |'];

		it('agree when every rule carries its own count', () => {
			expect(statedExceptions(table(...agreed))).toEqual(recordedExceptions(allowances));
		});

		it.each([
			['a count left behind when an exception was fixed', table('| Rule one | 3 |', agreed[1])],
			['a rule with no row', table(agreed[0])],
			['a row for a rule that is gone', table(...agreed, '| Rule three | 1 |')],
			['a second table restating a count', table(...agreed) + table(agreed[0])],
			['counts moved back into prose', 'Prose: 2 imports still break rule one.\n'],
		])('disagree on %s', (_drift, markdown) => {
			expect(statedExceptions(markdown)).not.toEqual(recordedExceptions(allowances));
		});
	});
});

const COMPONENT_LAYERS: Record<string, number> = {
	primitives: 0,
	composites: 1,
	layout: 2,
	shell: 3,
};
/** Feature directories sit alongside `shell/` at the top and may not import one another. */
const FEATURE_RANK = 3;

const componentDir = (repoPath: string) => repoPath.replace(/^src\/lib\/components\//, '').split('/')[0];
const rankOf = (dir: string) => COMPONENT_LAYERS[dir] ?? FEATURE_RANK;

describe('component layering', () => {
	/**
	 * `primitives ← composites ← layout ← shell + feature dirs`, and no two top-rank
	 * directories may import each other. A leaf layer reaching up into a feature dir
	 * inverts the arrow the whole barrel-size rule depends on.
	 */
	it('components import downward only', () => {
		const violations: string[] = [];
		for (const edge of edgesIn(COMPONENT_ROOT, /\.(ts|svelte)$/)) {
			if (!edge.to.startsWith('src/lib/components/')) continue;
			const from = componentDir(edge.from);
			const to = componentDir(edge.to);
			if (from === to) continue;
			const fromRank = rankOf(from);
			const toRank = rankOf(to);
			const sidewaysAtTop = fromRank === FEATURE_RANK && toRank === FEATURE_RANK;
			if (fromRank > toRank && !sidewaysAtTop) continue;
			violations.push(`${edge.from} -> ${to}`);
		}
		expectRatchet(violations, KNOWN_LAYER_INVERSIONS, 'component layer direction');
	});

	/**
	 * The default barrel is the cheap surface: anything pulling a heavy or optional
	 * dependency (viz engines, Three.js, the markdown sanitiser) or app-specific
	 * chrome must be deep-imported instead.
	 */
	it('default barrel re-exports only the cheap layers', () => {
		const barrel = readFileSync(join(COMPONENT_ROOT, 'index.ts'), 'utf8');
		const exported = [...barrel.matchAll(/export \* from '\.\/([\w-]+)'/g)].map((m) => m[1]).sort();
		expect(exported).toEqual(['composites', 'layout', 'primitives']);

		const composites = readFileSync(join(COMPONENT_ROOT, 'composites/index.ts'), 'utf8');
		const compositeExports = [...composites.matchAll(/export \* from '\.\/([\w-]+)'/g)].map((m) => m[1]);
		for (const heavy of HEAVY_COMPOSITES) {
			expect(compositeExports, `composites barrel must not re-export ${heavy}`).not.toContain(heavy);
		}
	});

	/**
	 * `vite.config.ts` declares every module under `src/lib/components/` side-effect
	 * free, which is what lets a barrel import ship only the components it names. The
	 * price of that declaration: a module imported purely for its side effects —
	 * `import '#lib/components/…'` with no bindings — is dropped from the build without
	 * a warning. Such an import must not exist; registration belongs inside a function
	 * or an effect, where using the export keeps the module.
	 */
	it('nothing imports a component module for its side effects alone', () => {
		const bare: string[] = [];
		for (const file of sourceFiles(join(ROOT, 'src'), /\.(ts|js|svelte)$/)) {
			for (const match of readFileSync(file, 'utf8').matchAll(/(?:^|\n)\s*import\s*['"]([^'"]+)['"]/g)) {
				const target = resolveSpecifier(file, match[1]);
				if (target?.startsWith('src/lib/components/') && !/\.css$/.test(target)) {
					bare.push(`${relative(ROOT, file)} -> ${match[1]}`);
				}
			}
		}
		expect(bare).toEqual([]);
	});
});

/** Composite directories whose dependency graph is too heavy for the default barrel. */
const HEAVY_COMPOSITES = ['chatbot', 'generative-surface', 'info-dialog'] as const;

/**
 * Empty, and it must stay that way. Every adapter now lives under `server/http/` or
 * carries a `*.hook.ts` / `*.adapter.ts` suffix, so this rule holds with no exceptions.
 * Do not re-open this list: a domain module that needs the framework is an adapter, and
 * belongs in one of those three places.
 */
const KNOWN_FRAMEWORK_IMPORTS: readonly string[] = [];

/** SvelteKit's environment-variable modules, declared by `src/env.ts`. */
const ENV_MODULE = /^\$app\/env\/(private|public)$/;

/**
 * Modules that read `$app/env/private` directly. Each one is a module the bare-Bun scripts cannot
 * import. Shrink by threading the value in from the composition root, or by moving the read
 * to a `*.adapter.ts`; never grow.
 */
const KNOWN_ENV_IMPORTS: readonly string[] = [
	'src/lib/server/abuse/config.ts -> $app/env/private',
	'src/lib/server/auth/index.ts -> $app/env/private',
	'src/lib/server/auth/send-auth-email.ts -> $app/env/private',
	// The Upstash client is split out of the barrel so the barrel can re-export the cache
	// modules that need it.
	'src/lib/server/cache/client.ts -> $app/env/private',
	'src/lib/server/db/index.ts -> $app/env/private',
	'src/lib/server/graph/index.ts -> $app/env/private',
	'src/lib/server/jobs/dbops-refresh.ts -> $app/env/private',
	'src/lib/server/jobs/delivery-scheduler.ts -> $app/env/private',
	'src/lib/server/jobs/scheduler.ts -> $app/env/private',
	'src/lib/server/mcp/auth.ts -> $app/env/private',
	'src/lib/server/mcp/server-info.ts -> $app/env/private',
	'src/lib/server/mcp/telemetry/observer.ts -> $app/env/private',
	'src/lib/server/monitoring/r2.ts -> $app/env/private',
	'src/lib/server/monitoring/upstash.ts -> $app/env/private',
	'src/lib/server/neon/branches.ts -> $app/env/private',
	'src/lib/server/neon/client.ts -> $app/env/private',
	'src/lib/server/notifications/health.ts -> $app/env/private',
	'src/lib/server/notifications/channels/discord.ts -> $app/env/private',
	'src/lib/server/notifications/channels/email.ts -> $app/env/private',
	'src/lib/server/notifications/channels/telegram.ts -> $app/env/private',
	'src/lib/server/notifications/channels/web-push.ts -> $app/env/private',
	'src/lib/server/platform/index.ts -> $app/env/private',
	// The one read of ENCRYPTION_KEY. The AES-GCM primitive is caller-keyed so the bare-Bun
	// ingest scripts can decrypt the stored AI provider connection; the app threads the key
	// in from here.
	'src/lib/server/security/encryption-key.ts -> $app/env/private',
	'src/lib/server/security/subkey.ts -> $app/env/private',
	'src/lib/server/store/index.ts -> $app/env/private',
];

/**
 * Three domains still have no `index.ts` at all — `docs`, `mcp`, `test` — so for those the
 * rule is not merely broken but unfollowable. (`http/` and `showcases/` are excluded: the first is a sink reached by file, the second
 * a container whose subdirectories are the real domains.) The rest reach past a barrel
 * that already exports the symbol.
 *
 * `auth/admin-ids` is deliberate: a framework-free leaf that exists precisely so callers
 * can avoid pulling the Better Auth instance out of `auth/index.ts`.
 */
const KNOWN_DEEP_CROSS_DOMAIN_IMPORTS: readonly string[] = [
	// `ai/connections.ts` is reached by the bare-Bun ingest scripts; the security barrel
	// would drag `subkey.ts`'s `$env` read in behind it, so it takes the caller-keyed
	// AES-GCM leaf by file — the same reason `auth/admin-ids` is deep-imported.
	'src/lib/server/ai/connections.ts -> security/aes-gcm',
	'src/lib/server/ai/deskbot-retrieval.ts -> retrieval/ingest',
	'src/lib/server/ai/deskbot-retrieval.ts -> retrieval/types',
	'src/lib/server/ai/guard.ts -> abuse/decision.adapter',
	'src/lib/server/ai/tools/desk-read.ts -> desk/file-tree',
	'src/lib/server/auth/factor-changes.ts -> admin/audit',
	'src/lib/server/auth/grant-requests.ts -> admin/audit',
	'src/lib/server/auth/grants.ts -> admin/audit',
	'src/lib/server/blog/comments/mutations.ts -> admin/audit',
	'src/lib/server/cache/admin/queries.ts -> admin/announcements',
	'src/lib/server/cache/admin/queries.ts -> monitoring/upstash',
	'src/lib/server/content/push.ts -> auth/admin-ids',
	'src/lib/server/content/push.ts -> blog/pipeline',
	'src/lib/server/desk/file-tree.ts -> blog/queries',
	'src/lib/server/docs/loader.ts -> blog/pipeline',
	'src/lib/server/docs/loader.ts -> blog/types',
	'src/lib/server/http/guards.ts -> auth/admin-ids',
	'src/lib/server/imagemeta/extract.ts -> ai/budget',
	'src/lib/server/imagemeta/extract.ts -> ai/pricing',
	'src/lib/server/imagemeta/extract.ts -> store/image',
	'src/lib/server/imagemeta/handlers.ts -> store/image',
	'src/lib/server/jobs/blog-orphan-reaper.ts -> blog/queries',
	'src/lib/server/jobs/blog-orphan-reaper.ts -> store/blog',
	'src/lib/server/jobs/bot-ranges-refresh.ts -> analytics/bot-ranges',
	'src/lib/server/jobs/bot-ranges-refresh.ts -> analytics/datacenter-ranges',
	'src/lib/server/jobs/desk-retrieval-sync.ts -> ai/deskbot-retrieval',
	'src/lib/server/jobs/grant-request-expiry.ts -> auth/grant-requests',
	'src/lib/server/jobs/notification-delivery.ts -> notifications/outbox',
	'src/lib/server/jobs/notification-delivery.ts -> notifications/channels',
	'src/lib/server/jobs/notification-delivery.ts -> notifications/channels/types',
	'src/lib/server/jobs/notification-delivery.ts -> notifications/render-message',
	'src/lib/server/jobs/notification-digest.ts -> notifications/digest',
	'src/lib/server/mcp/demo/state.ts -> admin/audit',
	'src/lib/server/privacy/mutations.ts -> store/image',
	'src/lib/server/retrieval/embed.ts -> ai/provider-usage',
	'src/lib/server/search/adapters/docs.ts -> docs/manifest',
	'src/lib/server/showcases/image-kit/cost-estimate.ts -> ai/pricing',
	'src/lib/server/showcases/image-kit/embed.ts -> ai/provider-usage',
	'src/lib/server/showcases/image-kit/embed.ts -> retrieval/embed',
	'src/lib/server/showcases/image-kit/vision.ts -> ai/budget',
	'src/lib/server/showcases/image-kit/vision.ts -> ai/pricing',
];

/**
 * Empty, and it must stay that way. A `db/` module that needs a domain has found a
 * primitive that belongs in `db/`, not a reason to reopen this list.
 */
const KNOWN_DB_UPWARD_IMPORTS: readonly string[] = [];

/**
 * The retrieval core is one subsystem in two directories that call each other: `ai`
 * orchestrates over `retrieval`, and `retrieval` reaches back into `ai` twice — `ingest`
 * asks for the active chat model to write context prefixes and extract entities, and
 * `embed` reports each embedding call to the provider quota board. Splitting it means
 * injecting the model into `ingest()` at its three call sites and letting `retrieval` own
 * the embedding-call counter that `ai/quota` reads — a signature change, not a file move,
 * so it is recorded rather than done on the way past.
 */
const KNOWN_CYCLIC_DOMAINS: readonly string[] = ['ai', 'retrieval'];

/**
 * Two composites reaching into `layout/`, and one showcase reaching into `viz/`: a chart
 * library that a showcase reaches sideways for.
 */
const KNOWN_LAYER_INVERSIONS: readonly string[] = [
	'src/lib/components/composites/feedback-band/FeedbackBand.svelte -> layout',
	'src/lib/components/composites/showcase-layout/ShowcaseLayout.svelte -> layout',
	'src/lib/components/showcases/cycle/CycleWaterfall.svelte -> viz',
];

const KNOWN_EXCEPTIONS: Record<string, readonly string[]> = {
	'Domain modules import no framework surface': KNOWN_FRAMEWORK_IMPORTS,
	'Domain modules read no environment variable': KNOWN_ENV_IMPORTS,
	'Cross-domain imports resolve to the target barrel': KNOWN_DEEP_CROSS_DOMAIN_IMPORTS,
	'`db/` imports no sibling domain': KNOWN_DB_UPWARD_IMPORTS,
	'No domain sits in an import cycle': KNOWN_CYCLIC_DOMAINS,
	'Components import downward only': KNOWN_LAYER_INVERSIONS,
};
