<script lang="ts">
import Breadcrumbs, { type Breadcrumb } from './Breadcrumbs.svelte';

interface Props {
	title: string;
	description?: string;
	breadcrumbs?: Breadcrumb[];
	/** Less padding above and below, and less room beneath — the page below it is the point. */
	compact?: boolean;
	/** Center the title and description, for a page whose body is one centered column (legal pages). */
	centered?: boolean;
	/** Bindable rendered height (px) — lets sticky consumers set scroll-margin offsets. */
	headerHeight?: number;
	class?: string;
	children?: import('svelte').Snippet;
	details?: import('svelte').Snippet;
}

let {
	title,
	description,
	breadcrumbs = [],
	compact = false,
	centered = false,
	headerHeight = $bindable(0),
	class: className,
	children,
	details,
}: Props = $props();
</script>

<header
	class="page-header {compact ? 'compact' : ''} {centered ? 'centered' : ''} {className || ''}"
	bind:clientHeight={headerHeight}
>
	{#if breadcrumbs.length > 0}
		<div class="path"><Breadcrumbs {breadcrumbs} /></div>
	{/if}

	<div class="header-content">
		<div class="header-text">
			<h1>{title}</h1>
			{#if description}
				<p class="description">{description}</p>
			{/if}
		</div>

		{#if children}
			<div class="header-actions">
				{@render children()}
			</div>
		{/if}
	</div>

	{@render details?.()}
</header>

<style>
	.page-header {
		background: var(--color-bg);
		border-bottom: 1px solid var(--color-border);
		padding: var(--spacing-7) var(--page-gutter) var(--spacing-6);
		margin: var(--page-header-rise, calc(-1 * var(--spacing-7))) calc(-1 * var(--page-gutter)) var(--spacing-7);
		width: calc(100% + var(--page-gutter) * 2);
		box-sizing: border-box;
	}

	.page-header.compact {
		padding-block: var(--spacing-5) var(--spacing-4);
		margin-bottom: var(--spacing-4);
	}

	.page-header.compact .path {
		margin-bottom: var(--spacing-3);
	}

	.page-header.centered .header-text {
		text-align: center;
	}

	.path {
		margin-bottom: var(--spacing-4);
	}

	.header-content {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: var(--spacing-7);
	}

	.header-text {
		flex: 1;
		min-width: 0;
	}

	h1 {
		font-size: var(--text-h1);
		font-weight: 700;
		margin: 0;
		color: var(--color-fg);
		word-wrap: break-word;
	}

	.description {
		margin: var(--spacing-2) 0 0 0;
		font-size: var(--text-fluid-base);
		color: var(--color-muted);
		line-height: 1.6;
	}

	.header-actions {
		display: flex;
		align-items: center;
		gap: var(--spacing-3);
		flex-shrink: 0;
	}

	@media (max-width: 640px) {
		.page-header,
		.page-header.compact {
			padding-block: var(--spacing-4);
			margin-block: var(--page-header-rise, calc(-1 * var(--spacing-4))) var(--spacing-4);
		}

		.header-content {
			flex-direction: column;
			align-items: flex-start;
			gap: var(--spacing-4);
		}

		.header-actions {
			width: 100%;
			flex-wrap: wrap;
		}
	}
</style>
