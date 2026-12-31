<script lang="ts">
import { type Component, type ComponentProps, onMount, untrack } from 'svelte';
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
	purpose?: string;
	class?: string;
}

let {
	seed,
	actions,
	postCount = null,
	label = m.tribe_label(),
	purpose = m.tribe_entry_purpose(),
	class: className,
}: Props = $props();

const answerId = $props.id();
let answer = $state<HTMLElement>();

let Drawer = $state.raw<Component<ComponentProps<typeof TribeDrawer>, object, 'open'> | null>(null);
let open = $state(false);
let isLoading = $state(false);
let hasFailed = $state(false);

const seedKey = $derived(JSON.stringify([seed.type, seed.id]));
let read = $state.raw<{ seedKey: string; postCount: number } | null>(null);
const shownCount = $derived(read?.seedKey === seedKey ? read.postCount : postCount);
const count = $derived(shownCount === null ? null : formatNumber(shownCount, page.data.locale));
const labelWithPurpose = $derived(`${label}: ${purpose}`);
const name = $derived(count === null ? labelWithPurpose : m.tribe_entry_name({ label: labelWithPurpose, count }));

async function show() {
	if (!browser) return;
	if (isLoading) return;
	hasFailed = false;
	isLoading = true;
	try {
		Drawer ??= await (await import('./lazy-drawer.ts')).loadTribeDrawer();
		open = true;
		answer?.hidePopover?.();
	} catch {
		answer?.showPopover?.();
		hasFailed = true;
	} finally {
		isLoading = false;
	}
}

onMount(() => {
	if (answer?.popover && answer.matches(':popover-open')) void show();
});

$effect(() => {
	if (page.url.hash === tribeHash(seed)) void untrack(show);
});
</script>

<Button
	variant="ghost"
	size="sm"
	type="button"
	class={className}
	icon="i-lucide-messages-square"
	aria-haspopup="dialog"
	aria-busy={isLoading || undefined}
	popovertarget={answerId}
	popovertargetaction="show"
	onclick={(event) => {
		event.preventDefault();
		void show();
	}}
>
	{name}
</Button>
<span bind:this={answer} id={answerId} class="tribe-answer" popover role="status">
	{hasFailed ? m.tribe_entry_failed() : m.tribe_entry_opening()}
</span>

{#if Drawer}
	{#key seedKey}
		<Drawer bind:open {seed} {actions} {label} onread={(readCount) => (read = { seedKey, postCount: readCount })} />
	{/key}
{/if}

<style>
	:global(button:has(+ .tribe-answer)) {
		height: auto;
		min-height: 2rem;
		text-align: start;
	}

	:global(.tribe-answer) {
		inset: auto 0 var(--spacing-6);
		margin: 0 auto;
		padding: var(--spacing-3) var(--spacing-5);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-card);
		background: var(--surface-1);
		color: var(--color-fg);
	}

	@supports not selector(:popover-open) {
		:global(.tribe-answer) {
			display: none;
		}
	}
</style>
