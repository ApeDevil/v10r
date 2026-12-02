<script lang="ts">
import type { Snippet } from 'svelte';
import { Typography } from '#lib/components/primitives/index.ts';
import { deLocalizeHref, localizeHref } from '#lib/i18n/index.ts';
import { adminSectionTabs } from '#lib/nav/admin.ts';
import { sectionTabActive } from '#lib/nav/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { page } from '$app/state';
import type { LayoutData } from './$types';

let { children, data }: { children: Snippet; data: LayoutData } = $props();

const tabs = adminSectionTabs['/admin/access'];
/** The display text of a tab: the requests tab carries the pending count. */
const tabText = (t: (typeof tabs)[number]) =>
	t.href === '/admin/access/requests' ? `${t.label()} (${data.pendingRequestsCount})` : t.label();

const isActive = (tab: (typeof tabs)[number]) => sectionTabActive(deLocalizeHref(page.url.pathname), tab);
</script>

<div class="access">
	<header>
		<Typography variant="h1">{m.admin_nav_group_access()}</Typography>
		<nav aria-label={m.admin_nav_group_access()}>
			{#each tabs as t (t.href)}
				<a href={localizeHref(t.href)} class:active={isActive(t)} aria-current={isActive(t) ? 'page' : undefined}>{tabText(t)}</a>
			{/each}
		</nav>
	</header>
	{@render children()}
</div>

<style>
	.access {
		padding: var(--spacing-7);
	}
	header {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--spacing-3);
		margin-bottom: var(--spacing-5);
	}
	nav {
		display: flex;
		gap: var(--spacing-4);
	}
	nav a {
		color: var(--color-muted);
		text-decoration: none;
		padding-bottom: var(--spacing-1);
		border-bottom: 2px solid transparent;
	}
	nav a.active {
		color: var(--color-fg);
		border-bottom-color: var(--color-primary);
	}
</style>
