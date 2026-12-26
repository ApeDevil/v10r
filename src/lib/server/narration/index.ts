/**
 * Adaptive Content Narration on the server: the one place that decides, in the build, where a Read
 * aloud control goes. The markdown pipeline calls it over its tree (`#lib/server/blog/
 * rehype-narration.ts`); a page that draws its content with `svelte/server` calls `narrateHtml`
 * over the markup it drew. The same policy, sections and markup either way.
 */
import type { Locale } from '#lib/i18n/index.ts';
import type { ReadingMode } from '#lib/read-aloud/labels.ts';
import { parseFragment, serializeFragment } from './html-fragment.ts';
import {
	type NarrateOptions,
	type NarrationReport,
	narrateTree,
	narrationTemplate,
	readingControlsTemplate,
	type WholeReading,
	wholePlace,
} from './sections.ts';

export { parseFragment, serializeFragment } from './html-fragment.ts';
export type { NarrateOptions, NarrationReport, WholeReading } from './sections.ts';
export { narrateTree, narrationTemplate, readingControlsTemplate } from './sections.ts';
export { voiceAssistanceHtml } from './voice-assistance.ts';

/**
 * Narration for markup a page drew in the build (`svelte/server`): the same markup with a control
 * beside each substantial section. Pass
 * `template: false` where the page holds several narrated parts and places one template itself
 * (`narrationTemplateHtml`).
 *
 * The drawn markup reaches the page through `{@html}`, which is never hydrated as components, so
 * the hydration markers `svelte/server` wrote are dropped: an empty one at the top level ends the
 * `{@html}` block early on the client and fails the page's hydration.
 */
export function narrateHtml(html: string, options: NarrateOptions): { html: string; narration: NarrationReport } {
	const tree = parseFragment(withoutComments(html));
	const narration = narrateTree(tree, options);
	return { html: serializeFragment(tree), narration };
}

/**
 * The control template and the reading controls' template as markup, for a page that narrates
 * several parts and places them once.
 */
export function narrationTemplateHtml(lang: Locale, whole?: ReadingMode): string {
	return serializeFragment({
		type: 'root',
		children: [narrationTemplate(lang, whole), readingControlsTemplate(lang)],
	});
}

/** The control that reads a whole page, as markup for the page's header; hidden until script dresses it. */
export function wholeReadingHtml(whole: WholeReading): string {
	return serializeFragment({ type: 'root', children: [wholePlace(whole)] });
}

/**
 * The reading controls' template alone, for a hand-composed page that draws its own controls
 * (`ReadAloud.svelte`) and needs no control template.
 */
export function readingControlsHtml(lang: Locale): string {
	return serializeFragment({ type: 'root', children: [readingControlsTemplate(lang)] });
}

function withoutComments(html: string): string {
	return html.replace(/<!--[\s\S]*?-->/g, '');
}
