/**
 * Reads the registry off disk, with the generated verification projection attached.
 *
 * Separate from `schema.ts` because `import.meta.dir` is a Bun API. The app imports the
 * registry as a static JSON module through Vite instead, and pulling this file into that
 * graph would break `svelte-check` — which is why the types live in `schema.ts` where
 * both runtimes can share one declaration.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { withVerification } from './evidence/attach.ts';
import { parseRegistry, REGISTRY_FILENAME, type Registry } from './schema.ts';

/** The generated projection, beside the registry (`bun run patterns:evidence` writes it). */
export const PROJECTION_FILENAME = join('evidence', 'verification-projection.json');

/** Load and parse the registry JSON that sits next to this module. */
export function loadRegistry(dir: string = import.meta.dir): {
	registry: Registry | null;
	error: string | null;
	/** The structural errors one by one (`error` joins them), for a reader that lists them. */
	errors?: string[];
} {
	let raw: string;
	try {
		raw = readFileSync(join(dir, REGISTRY_FILENAME), 'utf8');
	} catch (cause) {
		return { registry: null, error: `cannot read ${REGISTRY_FILENAME}: ${String(cause)}` };
	}
	let data: unknown;
	try {
		data = JSON.parse(raw);
	} catch (cause) {
		return { registry: null, error: `${REGISTRY_FILENAME} is not valid JSON: ${String(cause)}` };
	}
	const { registry, errors } = parseRegistry(data);
	if (!registry) return { registry: null, error: errors.join('; '), errors };
	let projection: unknown;
	try {
		projection = JSON.parse(readFileSync(join(dir, PROJECTION_FILENAME), 'utf8'));
	} catch (cause) {
		return {
			registry: null,
			error: `cannot read ${PROJECTION_FILENAME} (run \`bun run patterns:evidence --derive\`): ${String(cause)}`,
		};
	}
	return { registry: withVerification(registry, projection), error: null };
}
