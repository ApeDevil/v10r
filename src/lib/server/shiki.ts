import { createHighlighterCore, type HighlighterCore } from 'shiki/core';
import { createOnigurumaEngine } from 'shiki/engine/oniguruma';

let highlighterPromise: Promise<HighlighterCore> | null = null;

/**
 * Uses shiki's default Oniguruma (WASM) engine, NOT the JS regex engine.
 *
 * The JS engine is the documented choice for smaller bundles and faster startup,
 * but neither benefit applies here and the tokenising cost is large. Measured in
 * the container, 200 renders of a TypeScript block, two runs:
 *
 *   engine   init      200 renders
 *   JS       16-20ms   6828 / 6689 ms   (~34 ms per render)
 *   WASM     31-32ms   1262 / 1300 ms   (~6.3 ms per render)
 *
 * So WASM costs ~15 ms once per process and saves ~27 ms on every highlight —
 * it pays for itself on the first code fence.
 *
 * Grammars and themes are imported one by one, never through the `shiki` entry: that entry
 * names every bundled grammar and theme, so each function bundle that highlights carried all
 * ~240 of them (7.8 MB of grammars, 1.4 MB of themes) to use nine and two.
 *
 * This is on a hot path: `/docs/**` is the largest traffic block, and crawlers
 * drive ~520 full docs renders/day against ~16 by humans.
 */
export function getHighlighter(): Promise<HighlighterCore> {
	if (!highlighterPromise) {
		highlighterPromise = createHighlighterCore({
			themes: [
				import('shiki/themes/github-light-high-contrast.mjs'),
				import('shiki/themes/github-dark-high-contrast.mjs'),
			],
			langs: [
				import('shiki/langs/svelte.mjs'),
				import('shiki/langs/typescript.mjs'),
				import('shiki/langs/css.mjs'),
				import('shiki/langs/html.mjs'),
				import('shiki/langs/javascript.mjs'),
				import('shiki/langs/json.mjs'),
				import('shiki/langs/bash.mjs'),
				import('shiki/langs/sql.mjs'),
				import('shiki/langs/rust.mjs'),
			],
			engine: createOnigurumaEngine(import('shiki/wasm')),
		});
	}
	return highlighterPromise;
}

/** Comments in the light theme are darkened to stay readable on the tinted surfaces of the palettes. */
export const CODE_THEMES = {
	themes: { light: 'github-light-high-contrast', dark: 'github-dark-high-contrast' },
	colorReplacements: { 'github-light-high-contrast': { '#66707b': '#49525b' } },
};

export async function highlight(code: string, lang: string): Promise<string> {
	const hl = await getHighlighter();
	return hl.codeToHtml(code, {
		lang,
		...CODE_THEMES,
	});
}
