<script lang="ts">
import { Card, markNotificationRead } from '#lib/components/composites/index.ts';
import { Stack } from '#lib/components/layout/index.ts';
import { Button } from '#lib/components/primitives/index.ts';
import { formatDate, localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { chatbotConversation } from '#lib/state/chatbot-conversation.svelte.ts';
import { enhance } from '$app/forms';
import AccountSetup from './_components/AccountSetup.svelte';

let { data } = $props();

const setupDone = $derived(data.setup.filter((step) => step.done).length);

const things = $derived([
	{ id: 'conversations', label: m.account_data_field_ai(), count: data.counts.conversations, href: '/account/data' },
	{ id: 'comments', label: m.account_data_field_comments(), count: data.counts.comments, href: '/blog' },
	{ id: 'feedback', label: m.account_data_field_feedback(), count: data.counts.feedback, href: '/account/feedback' },
	{
		id: 'palettes',
		label: m.account_data_field_palettes(),
		count: data.counts.palettes,
		href: '/showcases/shell/style',
	},
]);

const offers = $derived(
	[
		{
			id: 'velo',
			show: data.counts.conversations === 0,
			body: m.account_overview_offer_velo(),
			action: m.account_overview_offer_velo_action(),
			icon: 'i-lucide-bot',
			href: null,
		},
		{
			id: 'palette',
			show: data.counts.palettes === 0,
			body: m.account_overview_offer_palette(),
			action: m.account_overview_offer_palette_action(),
			icon: 'i-lucide-palette',
			href: '/showcases/shell/style',
		},
		{
			id: 'feedback',
			show: data.counts.feedback === 0,
			body: m.account_overview_offer_feedback(),
			action: m.account_overview_offer_feedback_action(),
			icon: 'i-lucide-message-square',
			href: '/feedback',
		},
	].filter((offer) => offer.show),
);

function when(iso: string): string {
	return formatDate(new Date(iso), data.locale, { dateStyle: 'medium', timeStyle: 'short' });
}
</script>

<Stack gap="6">
	{#if data.accountSetup}
		<AccountSetup offer={data.accountSetup} linkError={data.linkError} />
	{:else}
		<form method="POST" action="?/resumeSetup" use:enhance>
			<Button type="submit" variant="ghost" size="sm" icon="i-lucide-eye">{data.resumeSetup}</Button>
		</form>
	{/if}

	{#if setupDone < data.setup.length}
		<Card>
			{#snippet header()}
				<div class="card-head">
					<h2 class="text-fluid-lg font-semibold">{m.account_overview_setup_title()}</h2>
					<span class="text-sm text-muted">
						{m.account_overview_setup_progress({ done: setupDone, total: data.setup.length })}
					</span>
				</div>
			{/snippet}
			<ul class="setup">
				{#each data.setup as step (step.id)}
					<li class:done={step.done}>
						<span class={step.done ? 'i-lucide-check' : 'i-lucide-circle'} aria-hidden="true"></span>
						{#if step.done}
							<span>{step.label}</span>
						{:else}
							<a href={localizeHref(step.href)}>{step.label}</a>
						{/if}
					</li>
				{/each}
			</ul>
		</Card>
	{/if}

	<section aria-labelledby="things-title">
		<h2 id="things-title" class="text-fluid-lg font-semibold section-title">{m.account_overview_things_title()}</h2>
		<ul class="things">
			{#each things as thing (thing.id)}
				<li class="thing">
					<a href={localizeHref(thing.href)}>
						<span class="thing-count">{thing.count}</span>
						<span class="thing-label">{thing.label}</span>
					</a>
				</li>
			{/each}
		</ul>
	</section>

	{#if offers.length > 0}
		<Card>
			{#snippet header()}
				<h2 class="text-fluid-lg font-semibold">{m.account_overview_offer_title()}</h2>
			{/snippet}
			<ul class="offers">
				{#each offers as offer (offer.id)}
					<li>
						<p>{offer.body}</p>
						{#if offer.href}
							<Button href={localizeHref(offer.href)} variant="outline" size="sm" icon={offer.icon}>{offer.action}</Button>
						{:else}
							<Button variant="outline" size="sm" icon={offer.icon} onclick={() => chatbotConversation.open()}>
								{offer.action}
							</Button>
						{/if}
					</li>
				{/each}
			</ul>
		</Card>
	{/if}

	<Card>
		{#snippet header()}
			<h2 class="text-fluid-lg font-semibold">{m.account_overview_activity_title()}</h2>
		{/snippet}
		{#if data.previousSignIn}
			<p class="text-sm text-muted">{m.account_overview_last_sign_in({ date: when(data.previousSignIn) })}</p>
		{/if}
		{#if data.notifications.length > 0}
			<ul class="activity">
				{#each data.notifications as notification (notification.id)}
					<li class:unread={!notification.read}>
						<a
							href={notification.href}
							onclick={() => !notification.read && void markNotificationRead(notification.id)}>{notification.title}</a
						>
						<time class="text-sm text-muted" datetime={notification.createdAt}>{when(notification.createdAt)}</time>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="text-sm text-muted">{m.account_overview_no_notifications()}</p>
		{/if}
		<p class="mt-3">
			<a href={localizeHref('/account/notifications')}>{m.account_overview_all_notifications()}</a>
		</p>
	</Card>

	<details class="advanced">
		<summary>{m.account_overview_advanced()}</summary>
		<dl>
			<dt>{m.account_dashboard_label_email()}</dt>
			<dd><code>{data.advanced.email}</code></dd>
			<dt>{m.account_dashboard_label_user_id()}</dt>
			<dd><code>{data.advanced.id}</code></dd>
		</dl>
	</details>
</Stack>

<style>
	.card-head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--spacing-2);
	}

	.setup,
	.things,
	.offers,
	.activity {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.setup li {
		display: flex;
		align-items: center;
		gap: var(--spacing-2);
		min-height: 2.75rem;
	}

	.setup li.done {
		color: var(--color-muted);
	}

	.section-title {
		margin-bottom: var(--spacing-3);
	}

	.things {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
		gap: var(--spacing-3);
	}

	.thing a {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-1);
		width: 100%;
		height: 100%;
		padding: var(--spacing-4);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-card);
		color: var(--color-fg);
		text-decoration: none;
		transition: border-color var(--duration-fast) ease-out;
	}

	.thing a:hover {
		border-color: var(--color-primary);
	}

	.thing-count {
		font-size: var(--text-h2);
		font-weight: 700;
	}

	.thing-label {
		color: var(--color-muted);
	}

	.offers li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--spacing-2) var(--spacing-4);
		padding-block: var(--spacing-3);
	}

	.offers li + li,
	.activity li + li {
		border-top: 1px solid var(--color-border);
	}

	.offers p {
		margin: 0;
	}

	.activity {
		margin-top: var(--spacing-3);
	}

	.activity li {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: var(--spacing-1) var(--spacing-3);
		padding-block: var(--spacing-2);
	}

	.activity li.unread a {
		font-weight: 600;
	}

	.advanced summary {
		cursor: pointer;
		min-height: 2.75rem;
		display: flex;
		align-items: center;
		color: var(--color-muted);
	}

	.advanced dl {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: var(--spacing-2) var(--spacing-4);
		margin: var(--spacing-2) 0 0;
	}

	.advanced dd {
		margin: 0;
		overflow-wrap: anywhere;
	}

	@media (prefers-reduced-motion: reduce) {
		.thing a {
			transition: none;
		}
	}
</style>
