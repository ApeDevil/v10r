<script lang="ts">
import type { Snippet } from 'svelte';
import { NavTab, PageHeader, ShowcaseDocs } from '#lib/components/composites/index.ts';
import { PageContainer } from '#lib/components/layout/index.ts';
import { getShowcaseCard, getShowcaseTabs, showcaseBreadcrumbs } from '../showcases';

let { children }: { children: Snippet } = $props();

const card = getShowcaseCard('/showcases/ui');
const tabs = getShowcaseTabs('/showcases/ui');
</script>

<PageContainer class="py-7">
	<PageHeader
		title={card.title()}
		description={card.description()}
		breadcrumbs={showcaseBreadcrumbs(card)}
	>
		<ShowcaseDocs />
	</PageHeader>

	<NavTab {tabs} ariaLabel={(card.ariaLabel ?? card.title)()} />

	<div class="pt-6">
		{@render children()}
	</div>
</PageContainer>
