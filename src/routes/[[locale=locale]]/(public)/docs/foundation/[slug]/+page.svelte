<script lang="ts">
import DocPage from '#lib/components/docs/DocPage.svelte';

let { data } = $props();
</script>

<DocPage
	entry={data.entry}
	html={data.html}
	toc={data.toc}
	wholeReading={data.wholeReading}
	breadcrumbs={[
		{ label: 'Home', href: '/' },
		{ label: 'Patterns', href: '/docs/pattern-library' },
		{ label: 'Principles', href: '/docs/foundation' },
		{ label: data.entry.title },
	]}
	backHref="/docs/foundation"
	backLabel="Principles"
/>
