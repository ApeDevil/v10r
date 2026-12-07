<script lang="ts">
import DocPage from '#lib/components/docs/DocPage.svelte';

let { data } = $props();

// A document with a spatial narrative (written in by +page.server.ts) gets its script, and only
// then: every other doc page loads nothing more.
$effect(() => {
	void data.html;
	const root = document.querySelector<HTMLElement>('[data-glyph-narrative-root]');
	if (!root) return;
	let stop: (() => void) | undefined;
	let left = false;
	import('#lib/components/3d/glyphs/glyph-narrative-hydration.ts').then(({ hydrateGlyphNarrative }) => {
		if (!left) stop = hydrateGlyphNarrative(root);
	});
	return () => {
		left = true;
		stop?.();
	};
});
</script>

<DocPage
	entry={data.entry}
	html={data.html}
	toc={data.toc}
	breadcrumbs={[
		{ label: 'Home', href: '/' },
		{ label: 'Docs', href: '/docs' },
		{ label: 'Blueprint', href: '/docs/blueprint' },
		{ label: data.entry.title },
	]}
	backHref="/docs/blueprint"
	backLabel="Blueprint"
/>
