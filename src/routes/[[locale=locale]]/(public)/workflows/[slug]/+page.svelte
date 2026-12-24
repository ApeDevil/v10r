<script lang="ts">
import { PatternsShown } from '#lib/components/composites/index.ts';
import DocPage from '#lib/components/docs/DocPage.svelte';
import * as m from '#lib/paraglide/messages.js';
import { findWorkflow, workflowCategories } from '#lib/workflows/catalog.ts';
import { workflowDescriptions } from '#lib/workflows/descriptions.ts';

let { data } = $props();

// The card is client-safe catalog data, so its copy resolves in the reader's locale.
const card = $derived(findWorkflow(data.slug));
const category = $derived(workflowCategories.find((c) => c.id === card?.category));
const RELATION = {
	builds_on: m.workflow_patterns_relation_builds_on,
	composes: m.workflow_patterns_relation_composes,
	references: m.workflow_patterns_relation_references,
} as const;
const applied = $derived(
	data.patternsApplied.map((entry) => ({
		...entry,
		relation: `${RELATION[entry.relation]()}${entry.level && entry.level !== 'required' ? ` (${entry.level})` : ''}`,
	})),
);
</script>

{#if card}
	<DocPage
		entry={{ title: card.title(), description: workflowDescriptions[card.slug]() }}
		html={data.html}
		lang={data.lang}
		headLang={data.locale}
		toc={data.toc}
		wholeReading={data.wholeReading}
		breadcrumbs={[
			{ label: m.nav_home(), href: '/' },
			{ label: m.nav_workflows(), href: '/workflows' },
			...(category ? [{ label: category.label(), href: `/workflows#${category.id}` }] : []),
			{ label: card.title() },
		]}
		backHref="/workflows"
		backLabel={m.nav_workflows()}
	/>
	<PatternsShown patterns={applied} heading={m.workflow_patterns_heading()} note={m.workflow_patterns_note()} />
{/if}
