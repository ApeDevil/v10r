<script lang="ts">
import type { Snippet } from 'svelte';
import { Typography } from '#lib/components/primitives/index.ts';
import { deLocalizeHref, localizeHref } from '#lib/i18n/index.ts';
import { adminSectionTabs } from '#lib/nav/admin.ts';
import { sectionTabActive } from '#lib/nav/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { afterNavigate } from '$app/navigation';
import { page } from '$app/state';

let { children }: { children: Snippet } = $props();

const tabs = adminSectionTabs['/admin/mcp'];

// The demo tab is exact (`adminSectionTabs`): `/admin/mcp` is a prefix of the usage page.
const isActive = (tab: (typeof tabs)[number]) => sectionTabActive(deLocalizeHref(page.url.pathname), tab);
const activeTab = $derived(tabs.find((t) => isActive(t)));

// Move focus on real tab changes (not initial hydration) for keyboard/SR users.
let contentEl = $state<HTMLDivElement>();
afterNavigate(({ type, shallow }) => {
	if (type !== 'enter' && !shallow) contentEl?.focus();
});
</script>

<section class="mcp-section">
	<header class="mcp-header">
		<Typography variant="h1">MCP</Typography>
		<nav class="mcp-tabs" aria-label="MCP sections">
			{#each tabs as t (t.href)}
				<a
					href={localizeHref(t.href)}
					class:active={isActive(t)}
					aria-current={isActive(t) ? 'page' : undefined}>{t.label()}</a
				>
			{/each}
		</nav>
	</header>

	<div
		class="mcp-content"
		tabindex="-1"
		bind:this={contentEl}
		aria-label={m.admin_nav_panel_aria({ name: (activeTab ?? tabs[0]).label() })}
	>
		{@render children()}
	</div>
</section>

<style>
.mcp-header {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: var(--spacing-3);
	margin-bottom: var(--spacing-5);
}
.mcp-tabs {
	display: flex;
	gap: var(--spacing-4);
	overflow-x: auto;
	scrollbar-width: thin;
	max-width: 100%;
}
.mcp-tabs a {
	color: var(--color-muted);
	text-decoration: none;
	padding-bottom: var(--spacing-1);
	border-bottom: 2px solid transparent;
	white-space: nowrap;
}
.mcp-tabs a:hover {
	color: var(--color-fg);
}
.mcp-tabs a.active {
	color: var(--color-fg);
	border-bottom-color: var(--color-primary);
}
.mcp-tabs a:focus-visible {
	outline: 2px solid var(--color-primary);
	outline-offset: 2px;
	border-radius: var(--radius-sm);
}
.mcp-content:focus {
	outline: none;
}
</style>
