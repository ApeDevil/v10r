<script lang="ts">
import type { Snippet } from 'svelte';
import { NavTab, PageHeader } from '#lib/components/composites/index.ts';
import { PageContainer } from '#lib/components/layout/index.ts';
import { Button } from '#lib/components/primitives/index.ts';
import { AppShell } from '#lib/components/shell/index.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import { accountSections } from '#lib/nav/index.ts';
import * as m from '#lib/paraglide/messages.js';
import type { LayoutData } from './$types';

let { data, children }: { data: LayoutData; children: Snippet } = $props();

const tabs = $derived(accountSections.map((s) => ({ ...s, label: s.label() })));
</script>

<AppShell session={data.session} isAdmin={data.isAdmin} announcements={data.announcements}>
	<PageContainer class="py-7">
		<PageHeader
			title={m.nav_account()}
			description={data.user.name.trim() ? m.account_welcome({ name: data.user.name }) : m.account_welcome_unnamed()}
			breadcrumbs={[
				{ label: m.nav_home(), href: '/' },
				{ label: m.nav_account() }
			]}
		>
			<Button
				href={localizeHref('/account/notifications')}
				variant="ghost"
				icon="i-lucide-bell"
				aria-label={data.unreadCount > 0
					? m.account_notifications_bell_unread({ count: data.unreadCount })
					: m.account_notifications_bell()}
			>
				{m.account_notifications_bell()}
				{#if data.unreadCount > 0}<span class="bell-count" aria-hidden="true">{data.unreadCount}</span>{/if}
			</Button>
		</PageHeader>

		<NavTab {tabs} ariaLabel={m.account_sections_aria()} />

		<div class="pt-6">
			{@render children()}
		</div>
	</PageContainer>
</AppShell>

<style>
	.bell-count {
		margin-inline-start: var(--spacing-2);
		min-width: 1.25rem;
		padding-inline: var(--spacing-1);
		border-radius: var(--radius-chip);
		background: var(--color-primary);
		color: var(--color-on-primary);
		font-size: var(--text-fluid-xs);
		line-height: 1.25rem;
		text-align: center;
	}
</style>
