<script lang="ts">
import { onMount, tick } from 'svelte';
import { apiFetch } from '#lib/api.ts';
import { claimAudio } from '#lib/audio-activity.ts';
import { Button } from '#lib/components/primitives/button/index.ts';
import { RadioGroup } from '#lib/components/primitives/radio-group/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { accountShellOf } from '#lib/state/account-shell.svelte.ts';
import { browserTranscriptionPaths } from '#lib/voice-input/browser-recognition.ts';
import { DICTATION_LANGUAGES } from '#lib/voice-input/dictation-language.ts';
import { type DictationSpot, dictationSpot, insertDictation } from '#lib/voice-input/dictation-text.ts';
import type { PathOffer } from '#lib/voice-input/path-choice.ts';
import { siteServicePath } from '#lib/voice-input/site-service.ts';
import type { TranscriptionFailure, TranscriptionPathId } from '#lib/voice-input/transcription-path.ts';
import { createVoiceInput, type VoiceInput, type VoiceInputState } from '#lib/voice-input/voice-input.ts';
import { storedVoiceInputPreference, storeVoiceInputPreference } from '#lib/voice-input/voice-input-preference.ts';
import { page } from '$app/state';

interface Props {
	value: string;
	phase?: VoiceInputState['phase'];
	field: HTMLTextAreaElement | null;
	locked: boolean;
}

let { value = $bindable(), phase = $bindable('idle'), field, locked }: Props = $props();

let voice: VoiceInput | undefined = $state();
let current = $state.raw<VoiceInputState>({ phase: 'idle' });
let language = $state('');
let chosen: TranscriptionPathId | undefined = $state();
let spot: DictationSpot | undefined;
let written: string | undefined;

const PATH_COPY: Record<
	TranscriptionPathId,
	{ notice: () => string; use: () => string; useAgain: () => string; listening: () => string }
> = {
	'on-device': {
		notice: m.composites_voice_input_device_notice,
		use: m.composites_voice_input_device_use,
		useAgain: m.composites_voice_input_device_use,
		listening: m.composites_voice_input_device_listening,
	},
	'browser-service': {
		notice: m.composites_voice_input_service_notice,
		use: m.composites_voice_input_service_agree,
		useAgain: m.composites_voice_input_service_use,
		listening: m.composites_voice_input_service_listening,
	},
	'site-service': {
		notice: m.composites_voice_input_cloudflare_notice,
		use: m.composites_voice_input_cloudflare_agree,
		useAgain: m.composites_voice_input_cloudflare_use,
		listening: m.composites_voice_input_cloudflare_listening,
	},
};

const FAILURE_COPY: Record<TranscriptionFailure, () => string> = {
	'permission-denied': m.composites_voice_input_permission_denied,
	'no-microphone': m.composites_voice_input_no_microphone,
	'no-speech': m.composites_voice_input_no_speech,
	connection: m.composites_voice_input_connection,
	unavailable: m.composites_voice_input_stopped_unavailable,
	'signed-out': m.composites_voice_input_signed_out,
	'too-fast': m.composites_voice_input_too_fast,
	'person-limit': m.composites_voice_input_person_limit,
	'site-limit': m.composites_voice_input_site_limit,
	'service-closed': m.composites_voice_input_service_closed,
	unknown: m.composites_voice_input_failed,
};

const closable = $derived(
	current.phase === 'finishing' ? current.path.finishWaitMs !== undefined : current.phase !== 'idle',
);
const usable = $derived(
	current.phase === 'offering' ? current.offers.filter(({ availability }) => availability !== 'unavailable') : [],
);

function isDictating() {
	return current.phase === 'listening' || current.phase === 'finishing';
}

onMount(() => {
	const created = createVoiceInput({
		paths: [
			...browserTranscriptionPaths(window),
			siteServicePath({
				offered: () => accountShellOf(page.data).session?.transcriptionOffered === true,
				send: apiFetch,
				browser: window,
			}),
		],
		pageLanguage: document.documentElement.lang,
		preference: { read: storedVoiceInputPreference, write: storeVoiceInputPreference },
		claimAudio,
		onstate: showState,
		ontranscript: write,
	});
	voice = created;
	language = created.language();
	const finishWhenHidden = () => {
		if (document.hidden) created.finish();
	};
	document.addEventListener('visibilitychange', finishWhenHidden);
	return () => {
		document.removeEventListener('visibilitychange', finishWhenHidden);
		created.cancel();
	};
});

$effect(() => {
	if (!field) return;
	const composer = new ResizeObserver(() => {
		if (field.offsetParent === null) voice?.cancel();
	});
	composer.observe(field);
	return () => composer.disconnect();
});

$effect(() => {
	if (locked) voice?.cancel();
});

$effect(() => {
	if (value !== written && isDictating()) voice?.cancel();
});

function showState(next: VoiceInputState) {
	if (next.phase === 'listening') {
		spot = dictationSpot(value, field?.selectionEnd ?? value.length);
		written = value;
	}
	current = next;
	phase = next.phase;
	language = voice?.language() ?? language;
	chosen = voice?.chosenPath();
}

async function write(transcript: string) {
	if (!spot || value !== written) return voice?.cancel();
	const { text, caret } = insertDictation(spot, transcript);
	written = text;
	value = text;
	await tick();
	if (field?.value !== text) return;
	field.setSelectionRange(caret, caret);
	field.dispatchEvent(new Event('input', { bubbles: true }));
}

function offerAction({ path, availability }: PathOffer): string {
	if (availability !== 'ready') return m.composites_voice_input_download();
	return chosen === path.id ? PATH_COPY[path.id].useAgain() : PATH_COPY[path.id].use();
}

export function press() {
	return voice?.press();
}
</script>

<div class="voice-input" class:quiet={current.phase === 'idle'} data-voice-input={current.phase}>
	<p role="status" class="status">
		{#if current.phase === 'checking'}
			{m.composites_voice_input_checking()}
		{:else if current.phase === 'downloading'}
			{m.composites_voice_input_downloading()}
		{:else if current.phase === 'listening'}
			{PATH_COPY[current.path.id].listening()}
		{:else if current.phase === 'finishing'}
			{m.composites_voice_input_finishing()}
		{:else if current.phase === 'failed'}
			{FAILURE_COPY[current.failure]()}
		{:else if current.phase === 'offering'}
			{#if current.downloadFailed}
				{m.composites_voice_input_download_failed()}
			{:else if usable.length === 0}
				{m.composites_voice_input_unavailable()}
			{:else}
				{m.composites_voice_input_choose()}
			{/if}
		{/if}
	</p>

	{#if current.phase === 'offering'}
		<RadioGroup
			orientation="horizontal"
			legend={m.composites_voice_input_language()}
			options={DICTATION_LANGUAGES.map(({ tag, name }) => ({ value: tag, label: name }))}
			value={language}
			onchange={(tag) => void voice?.chooseLanguage(tag)}
		/>
		{#each usable as offer (offer.path.id)}
			<div class="offer">
				<p>{PATH_COPY[offer.path.id].notice()}</p>
				<div class="actions">
					<Button variant="outline" size="sm" type="button" onclick={() => void voice?.choosePath(offer.path.id)}>
						{offerAction(offer)}
					</Button>
					{#if offer.path.audioLeavesDevice && chosen === offer.path.id}
						<Button variant="ghost" size="sm" type="button" onclick={() => void voice?.withdrawPath()}>
							{m.composites_voice_input_service_withdraw()}
						</Button>
					{/if}
				</div>
			</div>
		{/each}
	{/if}

	{#if closable}
		<div class="actions">
			{#if current.phase === 'listening'}
				<Button variant="outline" size="sm" type="button" onclick={() => voice?.finish()}>
					{m.composites_voice_input_stop()}
				</Button>
			{:else}
				<Button variant="ghost" size="sm" type="button" onclick={() => voice?.cancel()}>
					{m.composites_voice_input_close()}
				</Button>
			{/if}
			{#if current.phase === 'listening' || current.phase === 'failed'}
				<Button variant="ghost" size="sm" type="button" onclick={() => void voice?.showOffers()}>
					{m.composites_voice_input_settings()}
				</Button>
			{/if}
		</div>
	{/if}
</div>

<style>
	.voice-input {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-2);
		padding: var(--spacing-2) var(--spacing-3);
		border-top: 1px solid var(--color-border);
		font-size: var(--text-fluid-xs);
		color: var(--color-fg);
		max-height: 45vh;
		overflow-y: auto;
	}

	.voice-input.quiet {
		padding: 0;
		border: 0;
	}

	p {
		margin: 0;
		line-height: 1.5;
	}

	.offer {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-1);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2);
	}
</style>
