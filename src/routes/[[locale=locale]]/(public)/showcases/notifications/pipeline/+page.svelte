<script lang="ts">
import { Card, DiagGrid, DiagRow, EmptyState, NavSection, SignInNotice } from '#lib/components/composites/index.ts';
import { Cluster, Stack } from '#lib/components/layout/index.ts';
import { Badge, Button, Spinner } from '#lib/components/primitives/index.ts';
import * as m from '#lib/paraglide/messages.js';
import {
	followNotificationStream,
	type NotificationStreamStatus,
} from '#lib/showcases/notifications/notification-stream.ts';
import { enhance } from '$app/forms';

let { data } = $props();

let refreshing = $state(false);

let streamStatus = $state<NotificationStreamStatus>('connecting');
const sseStatus = $derived(data.signedOut ? 'connected' : streamStatus);
let unreadCount = $state(0);
let lastEvent = $state<{ type: string; time: string } | null>(null);
let reconnect = $state<() => void>();

$effect(() => {
	if (data.signedOut) return;
	const stream = followNotificationStream({
		onStatus: (status) => {
			streamStatus = status;
		},
		onUnread: (count) => {
			unreadCount = count;
		},
		onNew: () => {
			unreadCount++;
			lastEvent = { type: 'new', time: new Date().toLocaleTimeString() };
		},
	});
	reconnect = stream.reconnect;
	return stream.stop;
});

const sections = $derived([
	{ id: 'pipeline-sse', label: m.showcase_notifications_pipeline_card_sse() },
	{ id: 'pipeline-deliveries', label: m.showcase_notifications_pipeline_card_deliveries() },
]);
</script>
<NavSection {sections} />

<Stack gap="6">
	{#if data.signedOut}
		<SignInNotice />
	{/if}

	<Card id="pipeline-sse">
		{#snippet header()}
			<h2 class="text-fluid-lg font-semibold">{m.showcase_notifications_pipeline_card_sse()}</h2>
		{/snippet}

		<DiagGrid>
			<DiagRow label="Connection">
				{#if sseStatus === 'connected'}
					<Badge variant="success">Connected</Badge>
				{:else if sseStatus === 'connecting'}
					<Badge variant="warning">Connecting</Badge>
				{:else}
					<Badge variant="error">Disconnected</Badge>
					<Button variant="outline" size="sm" onclick={reconnect}>
						{m.showcase_notifications_pipeline_btn_reconnect()}
					</Button>
				{/if}
			</DiagRow>

			<DiagRow label="Unread Count">
				<Badge variant={unreadCount > 0 ? 'warning' : 'secondary'}>{unreadCount}</Badge>
			</DiagRow>

			<DiagRow label="Last Event">
				{#if lastEvent}
					<Badge variant="secondary">{lastEvent.type}</Badge>
					<code>{lastEvent.time}</code>
				{:else}
					&mdash;
				{/if}
			</DiagRow>
		</DiagGrid>
	</Card>

	<Card id="pipeline-deliveries">
		{#snippet header()}
			<Cluster justify="between">
				<h2 class="text-fluid-lg font-semibold">{m.showcase_notifications_pipeline_card_deliveries()}</h2>
				<form
					method="POST"
					action="?/refresh"
					use:enhance={() => {
						refreshing = true;
						return async ({ update }) => {
							await update();
							refreshing = false;
						};
					}}
				>
					<Button type="submit" variant="outline" size="sm" disabled={data.signedOut || refreshing}>
						{#if refreshing}
							<Spinner size="xs" class="mr-2" />
						{/if}
						<span class="i-lucide-refresh-cw h-4 w-4 mr-1"></span>
						{m.showcase_notifications_pipeline_btn_refresh()}
					</Button>
				</form>
			</Cluster>
		{/snippet}

		{#if data.recentNotifications.length === 0}
			<EmptyState
				icon="i-lucide-send"
				title={m.showcase_notifications_pipeline_empty_title()}
				description={m.showcase_notifications_pipeline_empty_desc()}
			/>
		{:else}
			<div class="history-table-wrap">
				<table class="history-table">
					<thead>
						<tr>
							<th>{m.showcase_notifications_pipeline_col_title()}</th>
							<th>{m.showcase_notifications_pipeline_col_type()}</th>
							<th>{m.showcase_notifications_pipeline_col_inapp()}</th>
							<th>{m.showcase_notifications_pipeline_col_email()}</th>
							<th>{m.showcase_notifications_pipeline_col_telegram()}</th>
							<th>{m.showcase_notifications_pipeline_col_discord()}</th>
							<th>{m.showcase_notifications_pipeline_col_time()}</th>
						</tr>
					</thead>
					<tbody>
						{#each data.recentNotifications as n}
							<tr>
								<td class="title-cell">{n.title}</td>
								<td><Badge variant="secondary">{n.type}</Badge></td>
								<td><Badge variant="success">sent</Badge></td>
								{#each n.channels as delivery}
									<td>
										{#if delivery}
											<Badge variant={delivery.variant}>{delivery.status}</Badge>
										{:else}
											&mdash;
										{/if}
									</td>
								{/each}
								<td class="time-cell">{n.age}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	</Card>
</Stack>

<style>
	.history-table-wrap {
		overflow-x: auto;
	}

	.history-table {
		width: 100%;
		border-collapse: collapse;
		font-size: var(--text-fluid-sm);
	}

	.history-table th {
		text-align: left;
		padding: var(--spacing-2) var(--spacing-3);
		font-weight: 600;
		color: var(--color-muted);
		border-bottom: 1px solid var(--color-border);
		white-space: nowrap;
	}

	.history-table td {
		padding: var(--spacing-2) var(--spacing-3);
		border-bottom: 1px solid var(--color-border);
		white-space: nowrap;
	}

	.history-table tbody tr:hover {
		background: var(--color-subtle);
	}

	.title-cell {
		max-width: 200px;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.time-cell {
		color: var(--color-muted);
	}
</style>
