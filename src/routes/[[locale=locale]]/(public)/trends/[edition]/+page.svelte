<script lang="ts">
import { BackLink, PageHeader } from '#lib/components/composites/index.ts';
import { PageContainer } from '#lib/components/layout/index.ts';
import * as m from '#lib/paraglide/messages.js';
import EditionChanges from '../_components/EditionChanges.svelte';
import TrendArticle from '../_components/TrendArticle.svelte';

let { data } = $props();
const copy = $derived(data.copy);
const locale = $derived(data.locale ?? 'en');
</script>

<svelte:head>
	<meta name="description" content={copy.editionLead} />
</svelte:head>

<PageContainer width="wide" class="pt-7">
	<PageHeader
		title={data.title}
		description={copy.editionLead}
		breadcrumbs={[{ label: m.nav_home(), href: '/' }, { label: copy.title, href: '/trends' }, { label: data.report.date }]}
	/>
	{#if locale !== 'en'}<p class="muted">{copy.languageNote}</p>{/if}

	<section aria-labelledby="changes">
		<h2 id="changes">{copy.changesHeading}</h2>
		<EditionChanges news={data.report.news} {copy} {locale} />
	</section>

	{#if data.report.trends.length > 0}
		<section aria-labelledby="technologies">
			<h2 id="technologies">{copy.listHeading}</h2>
			<div class="articles">
				{#each data.report.trends as trend (trend.id)}<TrendArticle {trend} {copy} {locale} />{/each}
			</div>
		</section>
	{/if}

	<BackLink href="/trends" label={copy.title} />
</PageContainer>

<style>
	h2 {
		margin: var(--spacing-6) 0 var(--spacing-3);
		font-size: var(--text-h2);
	}
	.muted {
		color: var(--color-muted);
		font-size: var(--text-sm);
	}
	.articles {
		display: grid;
		gap: var(--spacing-4);
	}
</style>
