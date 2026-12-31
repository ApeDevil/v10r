<script lang="ts">
import DocPage from '#lib/components/docs/DocPage.svelte';

let { data } = $props();
</script>

<DocPage
	entry={{ title: data.doc.title, description: data.doc.description }}
	html={data.html}
	toc={data.toc}
	wholeReading={data.wholeReading}
	markdownHref="/docs/{data.doc.slug}.md"
	breadcrumbs={[
		{ label: 'Home', href: '/' },
		{ label: 'Patterns', href: '/docs/pattern-library' },
		{ label: 'Blueprint', href: '/docs/blueprint' },
		{ label: data.doc.title },
	]}
	backHref="/docs/blueprint"
	backLabel="Blueprint"
/>
