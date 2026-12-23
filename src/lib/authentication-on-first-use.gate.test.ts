import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const SRC = join(ROOT, 'src');

const ANONYMOUS_REQUEST_ENTRIES = [
	'src/hooks.server.ts',
	'src/routes/[[locale=locale]]/+layout.server.ts',
	'src/routes/[[locale=locale]]/(public)/+layout.server.ts',
	'src/routes/[[locale=locale]]/(public)/+page.server.ts',
	'src/routes/api/analytics/journey/collect/+server.ts',
	'src/routes/api/analytics/journey/confirm/+server.ts',
	'src/routes/api/analytics/journey/landing/+server.ts',
] as const;

const REQUEST_AUTHENTICATION = 'src/request-authentication.server.ts';

const AUTHENTICATION_MODULES = [
	REQUEST_AUTHENTICATION,
	'src/lib/server/auth/index.ts',
	'src/lib/server/auth/session.adapter.ts',
] as const;

const isAuthenticationPackage = (specifier: string) =>
	specifier === 'better-auth' || specifier.startsWith('better-auth/') || specifier.startsWith('@better-auth/');

const STATIC_IMPORT =
	/(?:^|\n)\s*(?:import|export)\s+(?!type\b)(?:[^'";]*?\sfrom\s+)?['"]([^'"]+)['"]|(?:^|\n)\s*import\s+['"]([^'"]+)['"]/g;

function staticSpecifiers(file: string): string[] {
	const source = readFileSync(file, 'utf8')
		.replace(/\/\*[\s\S]*?\*\//g, '')
		.replace(/^\s*\/\/.*$/gm, '');
	return [...source.matchAll(STATIC_IMPORT)].map((match) => match[1] ?? match[2]);
}

function sourceFile(specifier: string, from: string): string | null {
	const base = specifier.startsWith('#lib/')
		? join(SRC, 'lib', specifier.slice('#lib/'.length))
		: specifier.startsWith('.')
			? resolve(dirname(from), specifier)
			: null;
	if (!base) return null;
	for (const candidate of [base, `${base}.ts`, `${base}.js`, join(base, 'index.ts')])
		if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
	return null;
}

interface Reach {
	packages: Map<string, string>;
	modules: Map<string, string>;
}

function staticReach(entry: string): Reach {
	const reach: Reach = { packages: new Map(), modules: new Map() };
	const queue = [join(ROOT, entry)];
	reach.modules.set(entry, entry);
	for (let file = queue.pop(); file; file = queue.pop()) {
		const trail = reach.modules.get(relative(ROOT, file)) ?? entry;
		for (const specifier of staticSpecifiers(file)) {
			const target = sourceFile(specifier, file);
			if (!target) {
				if (!specifier.startsWith('.') && !specifier.startsWith('#') && !specifier.startsWith('$'))
					reach.packages.set(specifier, trail);
				continue;
			}
			const name = relative(ROOT, target);
			if (reach.modules.has(name) || !/\.(?:ts|js)$/.test(target)) continue;
			reach.modules.set(name, `${trail} → ${name}`);
			queue.push(target);
		}
	}
	return reach;
}

describe('authentication is loaded by the first request that needs it', () => {
	for (const entry of ANONYMOUS_REQUEST_ENTRIES) {
		it(`${entry} reaches Better Auth through no static import`, () => {
			expect(existsSync(join(ROOT, entry)), `${entry} moved: name its successor here`).toBe(true);
			const reach = staticReach(entry);
			const found = [
				...[...reach.packages].filter(([specifier]) => isAuthenticationPackage(specifier)),
				...AUTHENTICATION_MODULES.flatMap((module) =>
					reach.modules.has(module) ? [[module, reach.modules.get(module)]] : [],
				),
			].map(([what, trail]) => `${what} via ${trail}`);
			expect(
				found,
				'A static import here loads the Better Auth graph (about 0.9 s CPU) and runs its resource seed on every ' +
					'instance start, for visitors who never sign in. Reach it through loadAuthentication() in hooks.server.ts ' +
					'or from the route that needs it (docs/blueprint/auth.md, Loaded on first use).',
			).toEqual([]);
		});
	}

	it('sees a static import of Better Auth when there is one', () => {
		const reach = staticReach(REQUEST_AUTHENTICATION);
		expect([...reach.packages.keys()].some(isAuthenticationPackage)).toBe(true);
		expect(reach.modules.has('src/lib/server/auth/index.ts')).toBe(true);
		expect(reach.modules.has('src/lib/server/auth/session.adapter.ts')).toBe(true);
	});

	it('the hooks load authentication through one memoised import', () => {
		const hooks = readFileSync(join(ROOT, 'src/hooks.server.ts'), 'utf8');
		expect(hooks.match(/import\('\.\/request-authentication\.server\.ts'\)/g)).toHaveLength(2);
		expect(hooks).toMatch(/authentication \?\?= import\('\.\/request-authentication\.server\.ts'\)/);
		expect(hooks).not.toMatch(/import\('#lib\/server\/auth\//);
	});
});
