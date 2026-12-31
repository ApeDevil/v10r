<script lang="ts">
import { type Component, type ComponentProps, untrack } from 'svelte';
import { Button } from '#lib/components/primitives/button/index.ts';
import { formatNumber } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import type { TribeAction } from '#lib/tribe/action.ts';
import { type TribeSeed, tribeHash } from '#lib/tribe/seed.ts';
import { browser } from '$app/env';
import { page } from '$app/state';
import type TribeDrawer from './TribeDrawer.svelte';

interface Props {
	seed: TribeSeed;
	actions: readonly TribeAction[];
	postCount?: number | null;
	label?: string;
	class?: string;
}

let { seed, actions, postCount = null, label = m.tribe_label(), class: className }: Props = $props();

let Drawer = $state.raw<Component<ComponentProps<typeof TribeDrawer>, object, 'open'> | null>(null);
let open = $state(false);
let isLoading = $state(false);
let hasFailed = $state(false);

const seedKey = $derived(JSON.stringify([seed.type, seed.id]));
let read = $state.raw<{ seedKey: string; postCount: number } | null>(null);
const shownCount = $derived(read?.seedKey === seedKey ? read.postCount : postCount);
const count = $derived(shownCount === null ? null : formatNumber(shownCount, page.data.locale));
const name = $derived(count === null ? label : m.tribe_entry_name({ label, count }));

async function show() {
	if (!browser) return;
	if (isLoading) return;
	hasFailed = false;
	isLoading = true;
	try {
		Drawer ??= await (await import('./lazy-drawer.ts')).loadTribeDrawer();
		open = true;
	} catch {
		hasFailed = true;
	} finally {
		isLoading = false;
	}
}

$effect(() => {
	if (page.url.hash === tribeHash(seed)) void untrack(show);
});
</script>

<span class="tribe-entry">
	<Button
		variant="ghost"
		size="sm"
		type="button"
		class={className}
		aria-label={name}
		aria-haspopup="dialog"
		aria-expanded={open}
		aria-busy={isLoading || undefined}
		title={label}
		onclick={show}
	>
		<span class="i-lucide-messages-square" aria-hidden="true"></span>
		<span class="caption">{postCount === null ? name : count}</span>
	</Button>
	<span class="failure" role="status">{hasFailed ? m.tribe_entry_failed() : ''}</span>
</span>

{#if Drawer}
	{#key seedKey}
		<Drawer bind:open {seed} {actions} {label} onread={(readCount) => (read = { seedKey, postCount: readCount })} />
	{/key}
{/if}

<style>
	.tribe-entry {
		display: inline-flex;
		align-items: center;
		gap: var(--spacing-2);
	}

	.caption {
		margin-inline-start: 0.4em;
		font-variant-numeric: tabular-nums;
	}

	.failure {
		font-size: var(--text-fluid-sm);
		color: var(--color-error);
	}
</style>
