<script lang="ts">
import type { Snippet } from 'svelte';
import { NavTab, ShowcaseHead } from '#lib/components/composites/index.ts';
import { PageContainer } from '#lib/components/layout/index.ts';
import { page } from '$app/state';

interface Props {
	width?: 'content' | 'default' | 'wide';
	containerClass?: string;
	wrapperClass?: string;
	compact?: boolean;
	children: Snippet;
}

let { width = 'default', containerClass = 'py-7', wrapperClass, compact = false, children }: Props = $props();
const wrapperPadding = $derived(compact ? 'pt-3' : 'pt-6');
const tabRows = $derived(page.data.showcaseHead?.tabRows ?? []);
</script>

<PageContainer {width} class={containerClass}>
	<ShowcaseHead {compact} />

	{#each tabRows as row, depth (depth)}
		<div class={depth > 0 ? 'pt-3' : undefined}>
			<NavTab tabs={row.tabs} ariaLabel={row.ariaLabel} />
		</div>
	{/each}

	<div class={wrapperClass ? `${wrapperPadding} ${wrapperClass}` : wrapperPadding}>
		{@render children()}
	</div>
</PageContainer>
