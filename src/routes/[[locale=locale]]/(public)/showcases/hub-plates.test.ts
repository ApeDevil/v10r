import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DOCS_SECTIONS } from '#lib/docs/sections.ts';
import { showcases } from '#lib/showcases/catalog/registry.ts';
import { studioAreas } from '#lib/studio/catalog.ts';
import { workflows } from '#lib/workflows/catalog.ts';

const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');

const hubs = [
	{ file: './showcase-plates.svg', cards: showcases.map((card) => card.href.slice('/showcases/'.length)) },
	{ file: '../workflows/workflow-plates.svg', cards: workflows.map((card) => card.slug) },
	{ file: '../docs/docs-plates.svg', cards: DOCS_SECTIONS.map((section) => section.href.slice('/docs/'.length)) },
	{ file: '../studio/studio-plates.svg', cards: studioAreas.flatMap((area) => area.modes.map((mode) => mode.slug)) },
];

describe('hub plates', () => {
	it.each(hubs)('$file draws every card of its hub once, and nothing else', ({ file, cards }) => {
		const drawn = [...read(file).matchAll(/<symbol id="([^"]+)"/g)].map(([, id]) => id);
		expect(drawn.sort()).toEqual([...cards].sort());
	});

	it.each(hubs)('$file takes its colors from theme tokens', ({ file }) => {
		const colors = [...read(file).matchAll(/ (?:fill|stroke)="([^"]+)"/g)].map(([, color]) => color);
		expect(colors.filter((color) => color !== 'none' && !color.startsWith('var(--color-'))).toEqual([]);
	});
});
