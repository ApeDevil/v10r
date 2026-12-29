<!--
@component
What a cloud service includes, what is used and what is left. Example figures are marked, and a number that cannot be
read is called unknown instead of zero.
-->
<script lang="ts">
import Badge from '#lib/components/primitives/badge/Badge.svelte';
import { Progress } from '#lib/components/primitives/progress/index.ts';
import { formatDate } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import type { ResourceUsage } from '#lib/workspace/resource-account.ts';
import { remainingResource } from '#lib/workspace/resource-policy.ts';
import { amountText, RESOURCE_NAME } from './workspace-figures.ts';

let { usage, locale }: { usage: readonly ResourceUsage[]; locale: string } = $props();

const NEARLY_USED = 0.8;

const rows = $derived(
	usage.map((allowance) => {
		const { resource, included, used } = allowance;
		const left = remainingResource(allowance);
		const amount = (value: number) => amountText(resource, value, locale);
		const known = typeof included === 'number' && typeof used === 'number';
		return {
			...allowance,
			name: RESOURCE_NAME[resource](),
			share: known && included > 0 ? (used / included) * 100 : undefined,
			nearlyUsed: known && used >= included * NEARLY_USED,
			text: known
				? m.workspace_controls_allowance({
						used: amount(used),
						included: amount(included),
						left: amount(left.state === 'within' ? left.remaining : 0),
					})
				: m.workspace_controls_allowance_unknown(),
		};
	}),
);
</script>

<ul>
	{#each rows as row (row.resource)}
		<li data-resource={row.resource}>
			<span class="name">
				<strong>{row.name}</strong>
				{#if row.basis === 'example'}<Badge variant="secondary">{m.workspace_controls_example()}</Badge>{/if}
				{#if row.nearlyUsed}<Badge variant="warning">{m.workspace_controls_nearly_used()}</Badge>{/if}
			</span>
			<span>{row.text}</span>
			{#if row.share !== undefined}
				<Progress size="sm" label={row.name} value={row.share} variant={row.nearlyUsed ? 'warning' : 'default'} />
			{/if}
			<span class="note">
				{#if row.usedBasis === 'example'}{m.workspace_controls_use_is_example()}{/if}
				{#if row.resetsAt}{m.workspace_controls_resets({ date: formatDate(new Date(row.resetsAt), locale, { dateStyle: 'medium', timeZone: 'UTC' }) })}{/if}
			</span>
		</li>
	{/each}
</ul>

<style>
	ul {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));
		gap: var(--spacing-4);
		margin: 0;
		padding: 0;
	}

	li {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-1);
	}

	.name {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2);
	}

	.note {
		font-size: var(--text-fluid-xs);
		color: var(--color-muted);
	}
</style>
