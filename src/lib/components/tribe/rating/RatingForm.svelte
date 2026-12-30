<script lang="ts">
import { FormField } from '#lib/components/composites/form-field/index.ts';
import { Button, RadioGroup, Textarea } from '#lib/components/primitives/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { CRITIQUE_MAX_LENGTH, MAX_STARS, MIN_STARS, type PublicCritique } from '#lib/tribe/rating.ts';
import type { TribeSeed } from '#lib/tribe/seed.ts';
import { usedTribeFetch } from '../tribe-fetch.ts';

interface Props {
	seed: TribeSeed;
	stars: number | null;
	own: PublicCritique | null;
	onchanged: (outcome: 'saved' | 'withdrawn') => Promise<void>;
	oncancel: () => void;
}

let { seed, stars, own, onchanged, oncancel }: Props = $props();
const tribeFetch = usedTribeFetch();

const choices = Array.from({ length: MAX_STARS - MIN_STARS + 1 }, (_, index) => {
	const count = MIN_STARS + index;
	return { value: String(count), label: m.tribe_rating_stars({ stars: count, max: MAX_STARS }), icon: 'i-lucide-star' };
});

// svelte-ignore state_referenced_locally
let chosen = $state(stars === null ? '' : String(stars));
// svelte-ignore state_referenced_locally
let words = $state(own?.critique ?? '');
let isSending = $state(false);
let failure = $state('');

const isModerated = $derived(own !== null && own.status !== 'visible');
const isTooLong = $derived(words.trim().length > CRITIQUE_MAX_LENGTH);

async function failureText(response: Response): Promise<string> {
	const answer = (await response.json().catch(() => null)) as { error?: { code?: string } } | null;
	if (response.status === 429) return m.tribe_rate_limited();
	if (response.status === 401) return m.tribe_rating_signed_out();
	if (answer?.error?.code === 'critique_moderated') return m.tribe_rating_words_locked();
	return m.tribe_rating_failed();
}

async function send(outcome: 'saved' | 'withdrawn', init: RequestInit) {
	if (isSending) return;
	isSending = true;
	failure = '';
	try {
		const response = await tribeFetch('/api/tribe/rating', {
			...init,
			headers: { 'Content-Type': 'application/json' },
		});
		if (response.ok) await onchanged(outcome);
		else failure = await failureText(response);
	} catch {
		failure = m.tribe_rating_failed();
	} finally {
		isSending = false;
	}
}

function save(event: SubmitEvent) {
	event.preventDefault();
	if (!chosen) {
		failure = m.tribe_rating_choose();
		return;
	}
	if (isTooLong) return;
	const critique = isModerated ? undefined : words.trim() || undefined;
	void send('saved', { method: 'PUT', body: JSON.stringify({ seed, stars: Number(chosen), critique }) });
}

function withdraw() {
	void send('withdrawn', { method: 'DELETE', body: JSON.stringify({ seed }) });
}
</script>

<form class="flex flex-col gap-4" onsubmit={save}>
	<RadioGroup legend={m.tribe_rating_legend()} options={choices} bind:value={chosen} orientation="horizontal" />

	{#if isModerated}
		<p class="m-0 text-fluid-sm text-muted">{m.tribe_rating_words_locked()}</p>
	{:else}
		<FormField
			label={m.tribe_rating_critique_label()}
			description={m.tribe_rating_critique_hint({ max: CRITIQUE_MAX_LENGTH })}
			error={isTooLong ? m.tribe_rating_critique_too_long({ max: CRITIQUE_MAX_LENGTH }) : undefined}
		>
			{#snippet children({ fieldId, describedBy })}
				<Textarea id={fieldId} aria-describedby={describedBy} error={isTooLong} bind:value={words} autosize={240} />
			{/snippet}
		</FormField>
	{/if}

	{#if failure}<p class="m-0 text-fluid-sm text-error" role="alert">{failure}</p>{/if}

	<div class="flex flex-wrap gap-2">
		<Button type="submit" size="sm" variant="primary" icon="i-lucide-check" disabled={isSending}>
			{m.tribe_rating_save()}
		</Button>
		{#if stars !== null}
			<Button type="button" size="sm" variant="outline" icon="i-lucide-undo-2" disabled={isSending} onclick={withdraw}>
				{m.tribe_rating_withdraw()}
			</Button>
		{/if}
		<Button type="button" size="sm" variant="ghost" icon="i-lucide-x" disabled={isSending} onclick={oncancel}>
			{m.tribe_cancel()}
		</Button>
	</div>
</form>
