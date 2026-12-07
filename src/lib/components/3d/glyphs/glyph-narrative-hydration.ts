/**
 * Brings a server-rendered spatial narrative to life: reads the props written beside it and
 * hydrates the narrative over the HTML that is already on screen. A page imports this lazily and
 * only when its document has a narrative, so no other page pays for it.
 */
import { hydrate, unmount } from 'svelte';
import GlyphNarrative, { type GlyphNarrativeProps } from './GlyphNarrative.svelte';

/** Hydrates the narrative in `root` (`[data-glyph-narrative-root]`); returns what tears it down. */
export function hydrateGlyphNarrative(root: HTMLElement): () => void {
	const written = root.previousElementSibling;
	if (!(written instanceof HTMLScriptElement) || !written.hasAttribute('data-glyph-narrative-props')) return () => {};
	const props = JSON.parse(written.textContent ?? '{}') as GlyphNarrativeProps;
	const narrative = hydrate(GlyphNarrative, { target: root, props });
	return () => {
		void unmount(narrative);
	};
}
