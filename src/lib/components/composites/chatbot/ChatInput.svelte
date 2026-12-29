<script lang="ts">
import { tick } from 'svelte';
import { Button } from '#lib/components/primitives/button/index.ts';
import { Textarea } from '#lib/components/primitives/textarea/index.ts';
import * as m from '#lib/paraglide/messages.js';
import type { VoiceInputState } from '#lib/voice-input/voice-input.ts';

interface Props {
	value: string;
	/** A response is in flight. The composer stays typeable (the caret survives the turn);
	 * Enter and Send are held, and Send becomes Stop when `onstop` is wired. */
	loading?: boolean;
	/** Sign-in gate: locks the input WITHOUT the loading spinner (a gated input must
	 * not look permanently busy). Pair with `signedOutHintId` for screen readers. */
	signedOut?: boolean;
	/** Id of the visible "sign in to send" text the disabled controls point at. */
	signedOutHintId?: string;
	contextCount?: number;
	onsubmit: () => void;
	/** Abort the in-flight response. Without it the Send button just waits (the desk panel). */
	onstop?: () => void;
	onopensettings?: () => void;
}

let {
	value = $bindable(''),
	loading = false,
	signedOut = false,
	signedOutHintId,
	contextCount = 0,
	onsubmit,
	onstop,
	onopensettings,
}: Props = $props();

let field: HTMLTextAreaElement | null = $state(null);
let VoiceInput: typeof import('./VoiceInput.svelte').default | undefined = $state();
let voiceInput: { press: () => Promise<void> | undefined } | undefined = $state();
let voicePhase = $state<VoiceInputState['phase']>('idle');
let voiceInputMissing = $state(false);

const dictating = $derived(voicePhase === 'listening' || voicePhase === 'finishing');
const voicePreparing = $derived(voicePhase === 'checking' || voicePhase === 'downloading');

async function pressMicrophone() {
	voiceInputMissing = false;
	try {
		VoiceInput ??= (await import('./VoiceInput.svelte')).default;
	} catch {
		voiceInputMissing = true;
		return;
	}
	await tick();
	await voiceInput?.press();
}

function handleKeydown(e: KeyboardEvent) {
	if (e.key === 'Enter' && !e.shiftKey) {
		e.preventDefault();
		if (value.trim() && !loading && !signedOut) {
			onsubmit();
		}
	}
}
</script>

<!--
	The AI Act Art. 50(1) disclosure lives HERE, on the shared input, rather than
	in each chat surface. Two surfaces render a chat — the Velo dock
	(Chatbot.svelte) and the desk panel (ChatPanel.svelte) — and both build their
	UI from these primitives, so a disclosure added to Chatbot.svelte alone would
	silently miss the other. Anchoring it to the input means any future chat
	surface inherits it by construction.

	Identification leads the sentence ("AI assistant — …") so the legally
	load-bearing fact is first, not buried behind the caveat.
-->
{#if VoiceInput}
	<VoiceInput bind:this={voiceInput} bind:value bind:phase={voicePhase} {field} locked={signedOut} />
{/if}
{#if voiceInputMissing}
	<p role="alert" class="voice-input-missing">{m.ai_chat_error_generic()}</p>
{/if}

<div class="chat-input-container flex items-end gap-2 border-t border-border p-3">
	{#if onopensettings}
		<Button
			variant="ghost"
			size="icon"
			onclick={onopensettings}
			class="settings-btn"
			aria-label="Bot manager settings"
		>
			<span class="i-lucide-sliders-horizontal settings-icon"></span>
			{#if contextCount > 0}
				<span class="context-badge">{contextCount}</span>
			{/if}
		</Button>
	{/if}

	<Textarea
		bind:value
		bind:ref={field}
		look="composer"
		autosize={160}
		onkeydown={handleKeydown}
		placeholder="Type a message..."
		disabled={signedOut}
		aria-describedby={signedOut ? signedOutHintId : undefined}
		rows={1}
		class="flex-1"
	/>
	<Button
		variant="ghost"
		size="icon"
		type="button"
		onclick={pressMicrophone}
		disabled={signedOut}
		aria-describedby={signedOut ? signedOutHintId : undefined}
		class={dictating ? 'microphone-live shrink-0' : 'shrink-0'}
		aria-expanded={voicePhase === 'offering'}
		aria-label={dictating ? m.composites_voice_input_stop() : m.composites_voice_input_start()}
	>
		{#if voicePreparing}
			<span class="i-lucide-loader-2 h-4 w-4 animate-spin"></span>
		{:else}
			<!-- Lucide "mic", drawn here because an icon class would join the stylesheet that every page loads. -->
			<svg
				class="h-4 w-4"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
			>
				<path d="M12 19v3m7-12v2a7 7 0 0 1-14 0v-2" />
				<rect width="6" height="13" x="9" y="2" rx="3" />
			</svg>
		{/if}
	</Button>
	{#if loading && onstop}
		<Button variant="primary" size="icon" onclick={onstop} class="shrink-0" aria-label={m.ai_chat_stop()}>
			<span class="i-lucide-square h-4 w-4"></span>
		</Button>
	{:else}
		<Button
			variant="primary"
			size="icon"
			onclick={onsubmit}
			disabled={loading || signedOut || !value.trim()}
			aria-describedby={signedOut ? signedOutHintId : undefined}
			class="shrink-0"
			aria-label="Send message"
		>
			{#if loading}
				<span class="i-lucide-loader-2 h-4 w-4 animate-spin"></span>
			{:else}
				<span class="i-lucide-send h-4 w-4"></span>
			{/if}
		</Button>
	{/if}
</div>

<p class="ai-disclosure">{m.ai_disclosure_input_hint()}</p>

<style>
	/* Persistent AI Act Art. 50(1) disclosure. Small, but deliberately not
	   `--color-muted`: the obligation is to inform "clearly", and the Commission's
	   Art. 50 Guidelines (20 Jul 2026) single out low-contrast micro-copy as
	   failing it. This sits one step above muted so it stays legible without
	   competing with the input. Never set `aria-hidden` on it. */
	.ai-disclosure {
		margin: 0;
		padding: 0 var(--spacing-3) var(--spacing-2);
		font-size: var(--text-fluid-xs);
		line-height: 1.5;
		text-align: center;
		color: color-mix(in srgb, var(--color-fg) 62%, transparent);
	}


	.voice-input-missing {
		margin: 0;
		padding: var(--spacing-2) var(--spacing-3) 0;
		font-size: var(--text-fluid-xs);
		color: var(--color-error-fg);
	}

	:global(.microphone-live) {
		color: var(--color-error-fg);
		background-color: color-mix(in srgb, var(--color-error) 15%, transparent);
	}

	:global(.settings-btn) {
		position: relative;
		color: var(--color-muted);
	}

	.settings-icon {
		font-size: 16px;
	}

	.context-badge {
		position: absolute;
		top: 2px;
		right: 2px;
		min-width: 16px;
		height: 16px;
		padding: 0 4px;
		border-radius: var(--radius-lg);
		font-size: 10px;
		font-weight: 600;
		line-height: 16px;
		text-align: center;
		background: var(--color-primary);
		color: var(--color-on-primary);
	}

</style>
