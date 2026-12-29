<script lang="ts">
import { tick } from 'svelte';
import Card from '#lib/components/composites/card/Card.svelte';
import ShowcaseLayout from '#lib/components/composites/showcase-layout/ShowcaseLayout.svelte';
import Button from '#lib/components/primitives/button/Button.svelte';
import { Textarea } from '#lib/components/primitives/textarea/index.ts';
import type { BrowserSupport } from '#lib/showcases/voice-input/browser-support.ts';
import { accountShellOf } from '#lib/state/account-shell.svelte.ts';
import type { PathAvailability, TranscriptionPathId } from '#lib/voice-input/transcription-path.ts';
import type { VoiceInputState } from '#lib/voice-input/voice-input.ts';
import { page } from '$app/state';

let { data } = $props();
const copy = $derived(data.copy);

let text = $state('');
let field: HTMLTextAreaElement | null = $state(null);
let VoiceInput: typeof import('#lib/components/composites/chatbot/VoiceInput.svelte').default | undefined = $state();
let voiceInput: { press: () => Promise<void> | undefined } | undefined = $state();
let phase = $state<VoiceInputState['phase']>('idle');
let missing = $state(false);
let checking = $state(false);
let support = $state.raw<BrowserSupport>();

const dictating = $derived(phase === 'listening' || phase === 'finishing');

const paths = $derived<Array<{ id: TranscriptionPathId; name: string; audio: string; starts: string }>>([
	{ id: 'on-device', name: copy.device_name, audio: copy.device_audio, starts: copy.device_starts },
	{ id: 'browser-service', name: copy.service_name, audio: copy.service_audio, starts: copy.service_starts },
	{ id: 'site-service', name: copy.site_name, audio: copy.site_audio, starts: copy.site_starts },
]);

const availabilityCopy = $derived<Record<PathAvailability, string>>({
	ready: copy.state_ready,
	downloadable: copy.state_downloadable,
	downloading: copy.state_downloading,
	unavailable: copy.state_unavailable,
});

async function dictate() {
	missing = false;
	try {
		VoiceInput ??= (await import('#lib/components/composites/chatbot/VoiceInput.svelte')).default;
	} catch {
		missing = true;
		return;
	}
	await tick();
	await voiceInput?.press();
}

async function check() {
	missing = false;
	checking = true;
	try {
		const [{ browserSupport }, { storedVoiceInputPreference }] = await Promise.all([
			import('#lib/showcases/voice-input/browser-support.ts'),
			import('#lib/voice-input/voice-input-preference.ts'),
		]);
		support = await browserSupport(
			window,
			accountShellOf(page.data).session?.transcriptionOffered === true,
			document.documentElement.lang,
			storedVoiceInputPreference(),
		);
	} catch {
		missing = true;
	} finally {
		checking = false;
	}
}
</script>

<ShowcaseLayout>
	<div class="page">
		<p class="lede">{copy.lede}</p>

		<section class="part" aria-labelledby="dictate">
			<h2 id="dictate">{copy.try_heading}</h2>
			<p>{copy.try_body}</p>
			<Card>
				<div class="composer">
					<Textarea bind:value={text} bind:ref={field} aria-label={copy.field} rows={4} />
					<div>
						<Button variant={dictating ? 'outline' : 'primary'} onclick={dictate} aria-expanded={phase === 'offering'}>
							{dictating ? copy.stop : copy.dictate}
						</Button>
					</div>
					{#if VoiceInput}
						<VoiceInput bind:this={voiceInput} bind:value={text} bind:phase {field} locked={false} />
					{/if}
				</div>
			</Card>
		</section>

		<section class="part" aria-labelledby="paths">
			<h2 id="paths">{copy.paths_heading}</h2>
			<p>{copy.paths_body}</p>
			<div>
				<Button variant="outline" onclick={check} disabled={checking}>{copy.check}</Button>
			</div>
			<p role="status" class="next" data-next={support?.next}>
				{#if checking}{copy.checking}{:else if support}{copy[`next_${support.next}`]}{/if}
			</p>
			<ol class="paths">
				{#each paths as path (path.id)}
					<li data-path={path.id}>
						<Card>
							<h3>{path.name}</h3>
							<dl>
								<dt>{copy.audio_label}</dt>
								<dd>{path.audio}</dd>
								<dt>{copy.starts_label}</dt>
								<dd>{path.starts}</dd>
								{#each support?.languages ?? [] as language (language.name)}
									{@const availability = language.availability[path.id] ?? 'unavailable'}
									<dt>{language.name}</dt>
									<dd data-availability={availability}>{availabilityCopy[availability]}</dd>
								{/each}
							</dl>
						</Card>
					</li>
				{/each}
			</ol>
		</section>

		{#if missing}
			<p role="alert" class="missing">{copy.missing}</p>
		{/if}
	</div>
</ShowcaseLayout>

<style>
	.page,
	.part,
	.composer {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--spacing-4);
	}

	.page {
		gap: var(--spacing-8);
	}

	.lede {
		color: var(--color-muted);
	}

	.next:empty {
		display: none;
	}

	.next {
		font-weight: 600;
	}

	.paths {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 17rem), 1fr));
		gap: var(--spacing-4);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	h3 {
		margin-block-end: var(--spacing-3);
	}

	dl,
	dd {
		margin: 0;
	}

	dt {
		font-weight: 600;
	}

	dd {
		margin-block-end: var(--spacing-3);
		overflow-wrap: anywhere;
	}

	[data-availability='ready'] {
		color: var(--color-success-fg);
	}

	.missing {
		color: var(--color-error-fg);
	}
</style>
