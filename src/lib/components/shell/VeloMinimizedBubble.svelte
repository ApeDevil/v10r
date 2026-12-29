<script lang="ts">
/**
 * Floating restore affordance for a minimized Velo conversation on mobile, where the
 * sidebar (and its "Ask Velo" trigger) is offscreen in a closed drawer. Mounted in the
 * ROOT layout reading the chatbot-session singleton directly — it pulls NO AI SDK, so
 * it is cheap to have present everywhere. Hidden at md+ (desktop restores via the
 * sidebar trigger). Stacks above the 56px mobile menu FAB.
 */
import { IconButton } from '#lib/components/primitives/icon-button/index.ts';
import { chatbotConversation } from '#lib/state/chatbot-conversation.svelte.ts';
import { cn } from '#lib/utils/cn.ts';
</script>

{#if chatbotConversation.phase === 'minimized' && !chatbotConversation.embedded}
	<IconButton
		class="velo-bubble fab-keyboard-hide fixed right-[var(--fab-right-1)] z-fab text-fg shadow-lg"
		label={chatbotConversation.answerReady ? 'Resume Velo — new reply' : 'Resume Velo conversation'}
		onclick={() => chatbotConversation.restore()}
	>
		<span class="i-lucide-bot text-icon-lg"></span>
		<span class={cn('velo-bubble-dot', chatbotConversation.answerReady && 'velo-bubble-dot-ready')} aria-hidden="true">
			{#if chatbotConversation.answerReady}<span class="velo-bubble-ping"></span>{/if}
		</span>
	</IconButton>
{/if}

<style>
	/* The FAB look over the IconButton: display owned here (not a utility) so the md+ hide
	   can't lose a specificity race. */
	:global(.velo-bubble.icon-button) {
		display: flex;
		width: var(--fab-size);
		height: var(--fab-size);
		border: 1px solid var(--color-border);
		border-radius: 9999px;
		background-color: var(--surface-3);
		/* Slot row 2 of the shared --fab-* ladder — clears the corner FAB below. */
		bottom: var(--fab-bottom-2);
	}

	:global(.velo-bubble.icon-button:hover:not(:disabled)) {
		background-color: var(--surface-3);
	}

	@media (min-width: 768px) {
		:global(.velo-bubble.icon-button) {
			display: none;
		}
	}

	.velo-bubble-dot {
		position: absolute;
		top: -2px;
		right: -2px;
		width: 10px;
		height: 10px;
		border-radius: 9999px;
		background-color: var(--color-primary);
		box-shadow: 0 0 0 2px var(--color-bg);
	}

	.velo-bubble-dot-ready {
		width: 12px;
		height: 12px;
	}

	.velo-bubble-ping {
		position: absolute;
		inset: 0;
		border-radius: 9999px;
		background-color: var(--color-primary);
		animation: velo-bubble-ping 1.4s cubic-bezier(0, 0, 0.2, 1) infinite;
	}

	@keyframes velo-bubble-ping {
		75%,
		100% {
			transform: scale(2.2);
			opacity: 0;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.velo-bubble-ping {
			animation: none;
		}
	}
</style>
