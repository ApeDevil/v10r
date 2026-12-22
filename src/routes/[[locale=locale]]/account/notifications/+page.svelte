<script lang="ts">
import { EmptyState, NotificationCenter } from '#lib/components/composites/index.ts';
import { Cluster, Stack } from '#lib/components/layout/index.ts';
import { Button, buttonVariants } from '#lib/components/primitives/button/index.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { getToast } from '#lib/state/index.ts';
import { invalidate } from '$app/navigation';
import { page } from '$app/state';

let { data } = $props();

const toast = getToast();
let filter = $state('all');

async function handleMarkRead(id: string) {
	const res = await fetch(`/api/notifications/${id}/read`, {
		method: 'POST',
		headers: { 'X-Requested-With': 'fetch' },
	});
	if (res.ok) {
		await invalidate('app:notifications');
	}
}

async function handleMarkAllRead() {
	const res = await fetch('/api/notifications/read-all', {
		method: 'POST',
		headers: { 'X-Requested-With': 'fetch' },
	});
	if (res.ok) {
		const { data } = await res.json();
		toast.success(m.account_notifications_marked_read({ count: data.count }));
		await invalidate('app:notifications');
	}
}
</script>

<Stack gap="5">
	<Cluster justify="between">
		<h2 class="text-fluid-lg font-semibold">{m.account_notifications_heading()}</h2>
		<Cluster gap="3">
			{#if data.unreadCount > 0}
				<Button variant="ghost" size="sm" onclick={handleMarkAllRead}>
					{m.account_notifications_mark_all_read()}
				</Button>
			{/if}
			<a href={localizeHref('/account/notifications/settings')} class={buttonVariants({ variant: 'ghost', size: 'sm' })}>
				<span class="i-lucide-settings" aria-hidden="true"></span>
				{m.account_notifications_settings()}
			</a>
		</Cluster>
	</Cluster>

	{#if data.notifications.length === 0 && filter === 'all'}
		<EmptyState
			icon="i-lucide-bell-off"
			title={m.account_notifications_empty_title()}
			description={m.account_notifications_empty_description()}
		/>
	{:else}
		<NotificationCenter
			notifications={data.notifications}
			{filter}
			onFilterChange={(f) => filter = f}
			onMarkRead={handleMarkRead}
			focusId={page.url.searchParams.get('n')}
		/>
	{/if}
</Stack>
