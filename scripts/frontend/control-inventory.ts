/**
 * Print every native control in `src/` as JSON (identity, line, signature, allowance), for the
 * Stage 8D control inventory and for writing the component-first exception list.
 * Usage: bun scripts/frontend/control-inventory.ts > controls.json
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { nativeControls } from '../../src/lib/native-controls';

const ROOT = process.cwd();
function* svelteFiles(dir: string): Generator<string> {
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) yield* svelteFiles(path);
		else if (entry.name.endsWith('.svelte')) yield path;
	}
}
const controls = [...svelteFiles(join(ROOT, 'src'))].flatMap((path) =>
	nativeControls(readFileSync(path, 'utf8'), relative(ROOT, path)),
);
console.log(JSON.stringify(controls, null, '\t'));
