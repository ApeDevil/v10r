import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

const ALIASES: Record<string, string> = {
	'#lib/': 'src/lib/',
	'#mcp/': 'mcp/',
	'#patterns/': 'pattern-library/',
	'$lib/': 'src/lib/',
};

const RUNTIME_IMPORT =
	/(?:^|\n)\s*(?:import|export)\s+(?!type\s)(?:[\w*{}\s,$]+?\s+from\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;

function moduleFile(base: string): string | null {
	const bare = base.replace(/\?.*$/, '');
	const candidates = [bare, `${bare}.ts`, bare.replace(/\.js$/, '.ts'), join(bare, 'index.ts')];
	return candidates.find((path) => existsSync(path) && statSync(path).isFile()) ?? null;
}

/** Every module and package a set of entry modules can load at run time, statically or lazily. */
export function moduleReach(entries: readonly string[], root = process.cwd()) {
	const modules = new Set<string>();
	const packages = new Set<string>();
	const unresolved = new Set<string>();
	const queue = entries.map((entry) => join(root, entry));
	for (let file = queue.pop(); file; file = queue.pop()) {
		const path = relative(root, file);
		if (modules.has(path)) continue;
		modules.add(path);
		if (!/\.(ts|js|svelte)$/.test(file)) continue;
		for (const [, declared, lazy] of readFileSync(file, 'utf8').matchAll(RUNTIME_IMPORT)) {
			const specifier = declared ?? lazy ?? '';
			const alias = Object.keys(ALIASES).find((prefix) => specifier.startsWith(prefix));
			if (!alias && !specifier.startsWith('.')) {
				packages.add(specifier);
				continue;
			}
			const target = moduleFile(
				alias ? join(root, ALIASES[alias], specifier.slice(alias.length)) : join(dirname(file), specifier),
			);
			if (target) queue.push(target);
			else unresolved.add(`${path} → ${specifier}`);
		}
	}
	return { modules: [...modules], packages: [...packages], unresolved: [...unresolved] };
}
