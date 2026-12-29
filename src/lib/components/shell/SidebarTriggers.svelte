<script lang="ts">
/**
 * Quick access triggers for command palette + Velo (AI assistant).
 * Persistent buttons that transition between rail (icon-only) and expanded (fake input) modes.
 * Icons stay mounted across expand/collapse to prevent DOM swap jank.
 */

import { Kbd } from '#lib/components/primitives/kbd/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { shownShortcut } from '#lib/shortcuts/index.ts';
import { chatbotConversation } from '#lib/state/chatbot-conversation.svelte.ts';
import { getModals } from '#lib/state/modals.svelte.ts';
import { getSidebar } from '#lib/state/sidebar.svelte.ts';
import { cn } from '#lib/utils/cn.ts';
import SidebarAction from './SidebarAction.svelte';

interface Props {
	forceExpanded?: boolean; // Force expanded mode (for drawer)
	class?: string;
}

let { forceExpanded = false, class: className }: Props = $props();

const sidebar = getSidebar();
const modals = getModals();

const isExpanded = $derived(forceExpanded || sidebar.expanded);

/** The server cannot know the keyboard, so a Mac gets its key once the page runs. */
let cmdKey = $state('Ctrl+');
$effect(() => {
	cmdKey = shownShortcut(cmdKey);
});

// Velo trigger doubles as the restore affordance for a minimized/active conversation.
const chatActive = $derived(chatbotConversation.phase !== 'closed');
const veloLabel = $derived(
	chatActive ? m.shell_velo_resume() : isExpanded ? m.shell_velo_ask() : `${m.shell_velo_ask()} (${cmdKey}J)`,
);
</script>

<div class={cn('flex flex-col gap-2 p-2', className)}>
	<SidebarAction
		expanded={isExpanded}
		look="field"
		label={isExpanded ? m.shell_search() : `${m.shell_search()} (${cmdKey}K)`}
		text="{m.shell_search()}…"
		icon="i-lucide-search"
		onclick={() => modals.open('quickSearch')}
	>
		{#snippet trailing()}<Kbd keys="{cmdKey}K" size="sm" class="key-hint" />{/snippet}
	</SidebarAction>

	<SidebarAction
		expanded={isExpanded}
		look="field"
		label={veloLabel}
		text={chatActive ? m.shell_velo_resume() : `${m.shell_velo_ask()}…`}
		onclick={() => chatbotConversation.open()}
	>
		{#snippet iconSnippet()}
			<span class="relative flex shrink-0">
				<span class="i-lucide-bot text-icon-md" aria-hidden="true"></span>
				{#if chatActive}
					<span class={cn('velo-dot', chatbotConversation.answerReady && 'velo-dot-ready')} aria-hidden="true">
						{#if chatbotConversation.answerReady}<span class="velo-ping"></span>{/if}
					</span>
				{/if}
			</span>
		{/snippet}
		{#snippet trailing()}
			{#if chatActive}
				<span class="i-lucide-chevron-up text-icon-sm" aria-hidden="true"></span>
			{:else}
				<Kbd keys="{cmdKey}J" size="sm" class="key-hint" />
			{/if}
		{/snippet}
	</SidebarAction>
</div>

<style>
	@media (pointer: coarse) {
		:global(.key-hint) {
			display: none;
		}
	}

	/* Active-conversation indicator on the Velo trigger. Non-color encoding: an active
	 * thread is an 8px dot; an unseen reply is a larger 10px dot with a ping halo —
	 * size + motion, not hue alone. */
	.velo-dot {
		position: absolute;
		top: -3px;
		right: -3px;
		width: 8px;
		height: 8px;
		border-radius: 9999px;
		background-color: var(--color-primary);
		box-shadow: 0 0 0 2px var(--color-bg);
	}

	.velo-dot-ready {
		width: 10px;
		height: 10px;
	}

	.velo-ping {
		position: absolute;
		inset: 0;
		border-radius: 9999px;
		background-color: var(--color-primary);
		animation: velo-ping 1.4s cubic-bezier(0, 0, 0.2, 1) infinite;
	}

	@keyframes velo-ping {
		75%,
		100% {
			transform: scale(2.2);
			opacity: 0;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.velo-ping {
			animation: none;
		}
	}
</style>
