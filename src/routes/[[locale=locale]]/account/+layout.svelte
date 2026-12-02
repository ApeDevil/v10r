<script lang="ts">
import type { Snippet } from 'svelte';
import { NavTab, PageHeader } from '#lib/components/composites/index.ts';
import { PageContainer } from '#lib/components/layout/index.ts';
import { AppShell } from '#lib/components/shell/index.ts';
import { accountSections } from '#lib/nav/index.ts';
import * as m from '#lib/paraglide/messages.js';
import type { LayoutData } from './$types';

let { data, children }: { data: LayoutData; children: Snippet } = $props();

// The account sections come from the nav registry (`#lib/nav/account.ts`), labels resolved per render.
const tabs = $derived(accountSections.map((s) => ({ ...s, label: s.label() })));
</script>

<AppShell session={data.session} isAdmin={data.isAdmin} announcements={data.announcements}>
	<PageContainer class="py-7">
		<PageHeader
			title={m.nav_account()}
			description={m.account_welcome({ name: data.user.name })}
			breadcrumbs={[
				{ label: m.nav_home(), href: '/' },
				{ label: m.nav_account() }
			]}
		/>

		<NavTab {tabs} ariaLabel={m.account_sections_aria()} />

		<div class="pt-6">
			{@render children()}
		</div>
	</PageContainer>
</AppShell>
