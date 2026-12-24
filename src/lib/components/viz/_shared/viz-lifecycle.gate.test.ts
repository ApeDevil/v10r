import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const VIZ = join(process.cwd(), 'src/lib/components/viz');
const components = readdirSync(VIZ, { recursive: true, encoding: 'utf8' })
	.filter((path) => path.endsWith('.svelte'))
	.map((path) => ({ path, source: readFileSync(join(VIZ, path), 'utf8') }));

describe('viz lifecycle', () => {
	it('a renderer is torn down with its component, never by a navigation that may leave it mounted', () => {
		expect(components.filter(({ source }) => source.includes('beforeNavigate')).map(({ path }) => path)).toEqual([]);
	});

	it('every canvas carries an image role, without which its label is not exposed', () => {
		const canvases = components.flatMap(({ path, source }) =>
			[...source.matchAll(/<canvas[^>]*>/g)].map(([tag]) => ({ path, tag })),
		);
		expect(canvases.length).toBeGreaterThan(5);
		expect(canvases.filter(({ tag }) => !/role="img"[^>]*aria-label=/.test(tag)).map(({ path }) => path)).toEqual([]);
	});
});
