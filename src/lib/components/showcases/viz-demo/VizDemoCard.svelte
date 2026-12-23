<!--
@component
VizDemoCard — one visualization shown three ways: the rendered view, its data, and the code that
produced it, as tabs (bits-ui Tabs: arrow keys, Home/End, roving focus, tab/panel wiring). Used by
the viz and MCP showcases; the views offered are the snippets given.
-->
<script lang="ts">
import { Tabs } from 'bits-ui';
import type { Snippet } from 'svelte';
import * as m from '#lib/paraglide/messages.js';
import { cn } from '#lib/utils/cn.ts';

interface Props {
	title: string;
	description?: string;
	visualization: Snippet;
	dataTable?: Snippet;
	code?: Snippet;
	class?: string;
}

let { title, description, visualization, dataTable, code, class: className }: Props = $props();

/** The view shown: component-local, nobody else reads it. */
let view = $state<'chart' | 'data' | 'code'>('chart');

const views = $derived(
	[
		{ value: 'chart' as const, label: m.showcase_viz_demo_chart(), icon: 'i-lucide-bar-chart-3', body: visualization },
		dataTable && { value: 'data' as const, label: m.showcase_viz_demo_data(), icon: 'i-lucide-table', body: dataTable },
		code && { value: 'code' as const, label: m.showcase_viz_demo_code(), icon: 'i-lucide-code', body: code },
	].filter((v) => !!v),
);
</script>

<div class={cn('viz-demo-card', className)}>
	<div class="viz-header">
		<div>
			<h3 class="viz-title">{title}</h3>
			{#if description}
				<p class="viz-description">{description}</p>
			{/if}
		</div>
	</div>

	<Tabs.Root bind:value={view}>
		<Tabs.List class="viz-tabs" aria-label={m.showcase_viz_demo_views()}>
			{#each views as v (v.value)}
				<Tabs.Trigger value={v.value} class="viz-tab">
					<span class="{v.icon} text-icon-sm" aria-hidden="true"></span>
					{v.label}
				</Tabs.Trigger>
			{/each}
		</Tabs.List>
		{#each views as v (v.value)}
			<Tabs.Content value={v.value} class="viz-content">
				<div class="viz-{v.value}">
					{@render v.body()}
				</div>
			</Tabs.Content>
		{/each}
	</Tabs.Root>
</div>

<style>
	.viz-demo-card {
		border: 1px solid var(--color-border);
		border-radius: var(--radius-lg);
		background: var(--surface-1);
		overflow: hidden;
	}

	.viz-header {
		padding: var(--spacing-4) var(--spacing-6);
		border-bottom: 1px solid var(--color-border);
		background: var(--color-subtle);
	}

	.viz-title {
		font-size: var(--text-fluid-base);
		font-weight: 600;
		margin: 0;
		color: var(--color-fg);
	}

	.viz-description {
		margin: var(--spacing-1) 0 0 0;
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
		line-height: 1.5;
	}

	.viz-demo-card :global(.viz-tabs) {
		display: flex;
		gap: 0;
		overflow-x: auto;
		border-bottom: 1px solid var(--color-border);
		background: var(--color-subtle);
	}

	.viz-demo-card :global(.viz-tab) {
		display: flex;
		align-items: center;
		gap: var(--spacing-2);
		padding: var(--spacing-3) var(--spacing-5);
		font-size: var(--text-fluid-sm);
		font-weight: 500;
		color: var(--color-muted);
		border-bottom: 2px solid transparent;
		background: transparent;
		border-top: 0;
		border-left: 0;
		border-right: 0;
		cursor: pointer;
		transition: color var(--duration-fast), border-color var(--duration-fast);
	}

	.viz-demo-card :global(.viz-tab:hover) {
		color: var(--color-fg);
	}

	.viz-demo-card :global(.viz-tab[data-state='active']) {
		color: var(--color-fg);
		border-bottom-color: var(--color-primary);
	}

	.viz-demo-card :global(.viz-tab:focus-visible) {
		outline: 2px solid var(--color-primary);
		outline-offset: -2px;
		border-radius: var(--radius-sm);
	}

	.viz-demo-card :global(.viz-content) {
		padding: var(--spacing-6);
		min-height: 12rem;
	}

	.viz-chart {
		display: flex;
		justify-content: center;
		align-items: center;
		width: 100%;
	}

	.viz-data {
		width: 100%;
		overflow-x: auto;
	}

	.viz-code {
		width: 100%;
		overflow-x: auto;
	}

	.viz-code :global(pre) {
		margin: 0;
		padding: var(--spacing-4);
		border-radius: var(--radius-md);
		background: var(--color-subtle);
		font-family: 'Fira Code', 'Courier New', monospace;
		font-size: var(--text-fluid-sm);
		line-height: 1.6;
		color: var(--color-fg);
	}
</style>
