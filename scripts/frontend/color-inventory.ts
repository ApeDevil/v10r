/**
 * Print every hardcoded colour in `src/` as JSON (identity, line, literal, context), for the
 * Stage 8D colour inventory and for writing the colour-token gate's lists.
 * Usage: bun scripts/frontend/color-inventory.ts > colors.json
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { colorLiterals } from '../../src/lib/color-literals';

const ROOT = process.cwd();
function* sources(dir: string): Generator<string> {
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) {
			if (path.endsWith('src/lib/paraglide')) continue;
			yield* sources(path);
		} else if (/\.(svelte|ts|js|css)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) yield path;
	}
}
const found = [...sources(join(ROOT, 'src'))].flatMap((path) => {
	const file = relative(ROOT, path);
	try {
		return colorLiterals(readFileSync(path, 'utf8'), file);
	} catch (err) {
		console.error(`parse failed: ${file}: ${(err as Error).message}`);
		return [];
	}
});
console.log(JSON.stringify(found, null, '\t'));
