import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, it } from 'vitest';

/** Every page downloads the menu and all its modules import, in three languages (`docs/blueprint/velocity/runtime.md`). */
const IMPORT = /(?:from|import) '([^']+)'/g;

function fileFor(specifier: string, importer: string): string | null {
	const bare = specifier.startsWith('#lib/')
		? join('src/lib', specifier.slice('#lib/'.length))
		: specifier.startsWith('.')
			? join(dirname(importer), specifier)
			: null;
	return [bare, `${bare}.ts`].find((path) => path?.endsWith('.ts') && existsSync(path)) ?? null;
}

function modulesOf(entry: string): Set<string> {
	const found = new Set([entry]);
	for (const path of found)
		for (const [, specifier] of readFileSync(path, 'utf-8').matchAll(IMPORT)) {
			const file = fileFor(specifier, path);
			if (file) found.add(file);
		}
	return found;
}

it('the menu loads no page descriptions', () => {
	const modules = [...modulesOf('src/lib/nav/index.ts')];
	expect(modules).toContain('src/lib/showcases/catalog/directory.ts');
	const describing = modules.filter((path) => /\bm\.\w+_desc(ription)?\b/.test(readFileSync(path, 'utf-8')));
	expect(describing).toEqual([]);
});
