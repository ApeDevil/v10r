<script lang="ts">
import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';

interface Breadcrumb {
	label: string;
	href?: string;
}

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
	tabs?: import('svelte').Snippet;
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
	tabs,
	children,
	details,
}: Props = $props();

const processedBreadcrumbs = $derived(
	breadcrumbs.map((b, i) => ({
		...b,
		href: i === breadcrumbs.length - 1 ? undefined : b.href,
	})),
);
</script>

<header
	class="page-header {compact ? 'compact' : ''} {centered ? 'centered' : ''} {className || ''}"
	bind:clientHeight={headerHeight}
>
	{#if breadcrumbs.length > 0}
		<nav class="breadcrumbs" aria-label={m.primitives_breadcrumb_label()}>
			<ol>
				{#each processedBreadcrumbs as breadcrumb, i}
					<li>
						{#if breadcrumb.href}
							<a href={localizeHref(breadcrumb.href)}>{breadcrumb.label}</a>
						{:else}
							<span aria-current={i === processedBreadcrumbs.length - 1 ? 'page' : undefined}>{breadcrumb.label}</span>
						{/if}
						{#if i < processedBreadcrumbs.length - 1}
							<span class="separator" aria-hidden="true">/</span>
						{/if}
					</li>
				{/each}
			</ol>
		</nav>
	{/if}

	{@render tabs?.()}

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
		margin: calc(-1 * var(--spacing-7)) calc(-1 * var(--page-gutter)) var(--spacing-7);
		width: calc(100% + var(--page-gutter) * 2);
		box-sizing: border-box;
	}

	.page-header.compact {
		padding-block: var(--spacing-5) var(--spacing-4);
		margin-bottom: var(--spacing-4);
	}

	.page-header.compact .breadcrumbs {
		margin-bottom: var(--spacing-3);
	}

	.page-header.centered .header-text {
		text-align: center;
	}

	.breadcrumbs {
		margin-bottom: var(--spacing-4);
	}

	.breadcrumbs ol {
		display: flex;
		flex-wrap: wrap;
		list-style: none;
		margin: 0;
		padding: 0;
		gap: var(--spacing-2);
	}

	.breadcrumbs li {
		display: flex;
		align-items: center;
		gap: var(--spacing-2);
		font-size: var(--text-fluid-sm);
	}

	.breadcrumbs a {
		color: var(--color-primary);
		transition: color var(--duration-fast);
	}

	.breadcrumbs a:hover {
		color: var(--color-primary-hover);
	}

	.breadcrumbs a:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
		border-radius: var(--radius-sm);
	}

	.breadcrumbs li > span {
		color: var(--color-muted);
		font-weight: 500;
	}

	.separator {
		color: var(--color-muted);
		user-select: none;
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
			margin-block: calc(-1 * var(--spacing-4)) var(--spacing-4);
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
