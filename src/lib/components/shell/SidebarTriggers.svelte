<script lang="ts">
/**
 * Quick access triggers for command palette + Vely (AI assistant).
 * Persistent buttons that transition between rail (icon-only) and expanded (fake input) modes.
 * Icons stay mounted across expand/collapse to prevent DOM swap jank.
 */

import { Kbd } from '#lib/components/primitives/kbd/index.ts';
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

const cmdKey = 'Ctrl+';

// Vely trigger doubles as the restore affordance for a minimized/active conversation.
const chatActive = $derived(chatbotConversation.phase !== 'closed');
const velyLabel = $derived(
	chatActive
		? chatbotConversation.answerReady
			? 'Resume Vely — new reply'
			: 'Resume Vely conversation'
		: isExpanded
			? 'Ask Vely'
			: 'Ask Vely (Ctrl+J)',
);
</script>

<div class={cn('flex flex-col gap-2 p-2', className)}>
	<SidebarAction
		expanded={isExpanded}
		look="field"
		label={isExpanded ? 'Search' : 'Search (Ctrl+K)'}
		text="Search..."
		icon="i-lucide-search"
		onclick={() => modals.open('quickSearch')}
	>
		{#snippet trailing()}<Kbd keys="{cmdKey}K" size="sm" />{/snippet}
	</SidebarAction>

	<SidebarAction
		expanded={isExpanded}
		look="field"
		label={velyLabel}
		text={chatActive ? 'Resume Vely' : 'Ask Vely...'}
		onclick={() => chatbotConversation.open()}
	>
		{#snippet iconSnippet()}
			<span class="relative flex shrink-0">
				<span class="i-lucide-bot text-icon-md" aria-hidden="true"></span>
				{#if chatActive}
					<span class={cn('vely-dot', chatbotConversation.answerReady && 'vely-dot-ready')} aria-hidden="true">
						{#if chatbotConversation.answerReady}<span class="vely-ping"></span>{/if}
					</span>
				{/if}
			</span>
		{/snippet}
		{#snippet trailing()}
			{#if chatActive}
				<span class="i-lucide-chevron-up text-icon-sm" aria-hidden="true"></span>
			{:else}
				<Kbd keys="{cmdKey}J" size="sm" />
			{/if}
		{/snippet}
	</SidebarAction>
</div>

<style>
	/* Active-conversation indicator on the Vely trigger. Non-color encoding: an active
	 * thread is an 8px dot; an unseen reply is a larger 10px dot with a ping halo —
	 * size + motion, not hue alone. (arty owns final visual polish.) */
	.vely-dot {
		position: absolute;
		top: -3px;
		right: -3px;
		width: 8px;
		height: 8px;
		border-radius: 9999px;
		background-color: var(--color-primary);
		box-shadow: 0 0 0 2px var(--color-bg);
	}

	.vely-dot-ready {
		width: 10px;
		height: 10px;
	}

	.vely-ping {
		position: absolute;
		inset: 0;
		border-radius: 9999px;
		background-color: var(--color-primary);
		animation: vely-ping 1.4s cubic-bezier(0, 0, 0.2, 1) infinite;
	}

	@keyframes vely-ping {
		75%,
		100% {
			transform: scale(2.2);
			opacity: 0;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.vely-ping {
			animation: none;
		}
	}
</style>
