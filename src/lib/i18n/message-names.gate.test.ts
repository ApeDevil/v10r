import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const IMPORTED_WHOLE = /import \* as (\w+) from '#lib\/paraglide\/messages(?:\.js)?'/;

function usesTheWholeModule(source: string): boolean {
	const name = source.match(IMPORTED_WHOLE)?.[1];
	if (!name) return false;
	return new RegExp(`(?<![\\w.$'"\`])${name}(?:\\[| as (?:unknown|Record)\\b)`).test(
		source.replace(IMPORTED_WHOLE, ''),
	);
}

describe('messages are named where they are used, so a bundle carries only its own', () => {
	it('notices a lookup by computed name', () => {
		const head = "import * as m from '#lib/paraglide/messages.js';\n";
		expect(usesTheWholeModule(`${head}const all = m as unknown as Record<string, () => string>;`)).toBe(true);
		expect(usesTheWholeModule(`${head}const text = m[key]();`)).toBe(true);
		expect(usesTheWholeModule(`${head}const text = m.nav_home();`)).toBe(false);
	});

	it('finds none in the app', () => {
		const files = globSync('src/**/*.{ts,svelte}', { exclude: ['**/*.test.ts', '**/paraglide/**'] });
		expect(files.length).toBeGreaterThan(1000);
		expect(files.filter((file) => usesTheWholeModule(readFileSync(file, 'utf8')))).toEqual([]);
	});
});
