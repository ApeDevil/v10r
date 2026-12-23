<script lang="ts">
import { Card, ConfirmDialog, EmptyState } from '#lib/components/composites/index.ts';
import { Stack } from '#lib/components/layout/index.ts';
import { Badge, Button } from '#lib/components/primitives/index.ts';
import { getToast } from '#lib/state/toast.svelte.ts';
import { enhance } from '$app/forms';

let { data, form } = $props();
const toast = getToast();

type Authorization = (typeof data.authorizations)[number];

let target = $state<Authorization | null>(null);
let confirmOpen = $state(false);
let revokeForm = $state<HTMLFormElement | null>(null);
let heading = $state<HTMLHeadingElement | null>(null);
let readingUsage = $state(false);

let usageRead = $state<string | null>(null);

const usage = $derived(
	usageRead ?? (form && 'usage' in form ? (form.usage ?? data.allowance?.unavailable) : undefined),
);

function askRevoke(authorization: Authorization) {
	target = authorization;
	confirmOpen = true;
}
</script>

<Stack gap="6">
	<Card>
		{#snippet header()}
			<h2 class="text-fluid-lg font-semibold" tabindex="-1" bind:this={heading}>{data.title}</h2>
		{/snippet}
		<p class="intro">{data.copy.intro}</p>

		{#if data.authorizations.length === 0}
			<EmptyState icon="i-lucide-plug" title={data.copy.emptyTitle} description={data.copy.emptyBody} />
		{:else}
			<ul class="connections">
				{#each data.authorizations as authorization (authorization.id)}
					<li class="connection">
						<div class="connection-info">
							<p class="connection-name">
								<strong><bdi>{authorization.name}</bdi></strong>
								{#if authorization.verifiedDomain}
									<Badge variant="success">{data.copy.verified}</Badge>
									<bdi class="muted">{authorization.verifiedDomain}</bdi>
								{:else}
									<Badge variant="warning">{data.copy.selfDeclared}</Badge>
								{/if}
							</p>
							<p class="muted">{data.copy.reach}</p>
							<ul class="reach">
								{#each authorization.services as service (service.id)}
									<li><Badge variant="secondary">{service.name}</Badge> {service.reach}</li>
								{/each}
								{#if authorization.staysConnected}
									<li>{data.copy.staysConnected}</li>
								{/if}
							</ul>
							<p class="muted">
								{authorization.authorizedOn}{#if authorization.lastActivity}{' · '}{authorization.lastActivity}{/if}
							</p>
						</div>
						<Button
							variant="outline"
							size="sm"
							aria-label={authorization.revokeTitle}
							onclick={() => askRevoke(authorization)}
						>
							{data.copy.revoke}
						</Button>
					</li>
				{/each}
			</ul>
		{/if}

		{#if data.allowance}
			<div class="allowance">
				<p>{data.allowance.shared}</p>
				<form
					method="POST"
					action="?/usage"
					use:enhance={({ cancel }) => {
						if (readingUsage) return cancel();
						readingUsage = true;
						return async ({ result }) => {
							readingUsage = false;
							const read = result.type === 'success' ? result.data?.usage : null;
							usageRead = typeof read === 'string' ? read : (data.allowance?.unavailable ?? null);
						};
					}}
				>
					<Button type="submit" variant="outline" size="sm" aria-busy={readingUsage}>{data.allowance.read}</Button>
				</form>
				<p class="usage" role="status">{usage}</p>
			</div>
		{/if}
	</Card>

	<Card>
		{#snippet header()}
			<h2 class="text-fluid-lg font-semibold">{data.messaging.heading}</h2>
		{/snippet}
		<p class="intro">{data.messaging.body}</p>
		<ul class="messaging">
			{#each data.messaging.channels as channel (channel.name)}
				<li>
					<span>{channel.name}</span>
					<Badge variant={channel.linked ? 'success' : 'outline'}>{channel.status}</Badge>
				</li>
			{/each}
		</ul>
		<Button href={data.messaging.manageHref} variant="outline" icon="i-lucide-message-circle">{data.messaging.manage}</Button>
	</Card>
</Stack>

<form
	method="POST"
	action="?/revoke"
	bind:this={revokeForm}
	use:enhance={() =>
		async ({ result, update }) => {
			await update();
			if (result.type === 'success') {
				toast.success(data.copy.revoked);
				heading?.focus();
			} else toast.error(data.copy.revokeFailed);
			target = null;
		}}
>
	<input type="hidden" name="authorizationId" value={target?.id ?? ''} />
</form>

<ConfirmDialog
	bind:open={confirmOpen}
	title={target?.revokeTitle ?? ''}
	description={data.copy.revokeConsequence}
	confirmLabel={data.copy.revoke}
	destructive
	onconfirm={() => {
		confirmOpen = false;
		revokeForm?.requestSubmit();
	}}
	oncancel={() => {
		confirmOpen = false;
		target = null;
	}}
/>

<style>
	.messaging {
		list-style: none;
		margin: 0 0 var(--spacing-4);
		padding: 0;
	}

	.messaging li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--spacing-3);
		min-height: 2.75rem;
	}

	.intro {
		margin: 0 0 var(--spacing-4);
		color: var(--color-muted);
	}

	.connections,
	.reach {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--spacing-2);
	}

	.connection {
		display: flex;
		justify-content: space-between;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--spacing-3);
		padding: var(--spacing-3);
		border-radius: var(--radius-sm);
	}

	.connection:nth-child(odd) {
		background: var(--color-subtle);
	}

	.connection-info {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-1);
		min-width: 0;
	}

	.connection-name {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--spacing-2);
		margin: 0;
		overflow-wrap: anywhere;
	}

	.reach {
		gap: var(--spacing-1);
		font-size: var(--text-fluid-sm);
	}

	.muted {
		margin: 0;
		color: var(--color-muted);
		font-size: var(--text-fluid-xs);
	}

	.allowance {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--spacing-2);
		margin-top: var(--spacing-4);
		padding-top: var(--spacing-4);
		border-top: 1px solid var(--color-border);
	}

	.allowance p {
		margin: 0;
	}
</style>
