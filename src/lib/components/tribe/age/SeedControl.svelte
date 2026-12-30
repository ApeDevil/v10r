<script lang="ts">
import { Button, RadioGroup } from '#lib/components/primitives/index.ts';
import * as m from '#lib/paraglide/messages.js';
import type { SeedControlProps } from '#lib/tribe/action-control.ts';
import { VOTABLE_AGE_LEVELS } from '#lib/tribe/age.ts';
import { usedTribeFetch } from '../tribe-fetch.ts';

let { seed, opening, refresh }: SeedControlProps = $props();
const tribeFetch = usedTribeFetch();

const panelId = $props.id();
const ownVote = $derived(opening.viewer?.ageVote ?? null);
const communityAgeLevel = $derived(opening.summary?.communityAgeLevel ?? 0);
const levels = VOTABLE_AGE_LEVELS.map((age) => ({ value: String(age), label: m.tribe_age_level({ age }) }));

let isOpen = $state(false);
let isSending = $state(false);
let hasFailed = $state(false);
let chosen = $derived(ownVote === null ? '' : String(ownVote));
let toggle = $state<HTMLButtonElement | HTMLAnchorElement | null>(null);
const hasNewChoice = $derived(chosen !== '' && chosen !== String(ownVote));

async function send(method: 'PUT' | 'DELETE', vote: object) {
	if (isSending) return;
	isSending = true;
	hasFailed = false;
	try {
		const response = await tribeFetch('/api/tribe/age-vote', {
			method,
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ seed, ...vote }),
		});
		if (response.ok || response.status === 403) await refresh();
		hasFailed = !response.ok;
		if (response.ok) {
			isOpen = false;
			toggle?.focus();
		}
	} catch {
		hasFailed = true;
	} finally {
		isSending = false;
	}
}
</script>

<section aria-label={m.tribe_age_title()} class="flex flex-col gap-3">
	<div class="flex flex-wrap items-center justify-between gap-2">
		<p class="m-0 text-fluid-sm text-fg">
			{communityAgeLevel > 0 ? m.tribe_age_community({ age: communityAgeLevel }) : m.tribe_age_community_none()}
		</p>
		{#if opening.viewer}
			<Button
				bind:ref={toggle}
				variant="ghost"
				size="sm"
				icon="i-lucide-shield-alert"
				aria-expanded={isOpen}
				aria-controls={panelId}
				onclick={() => (isOpen = !isOpen)}
			>
				{ownVote === null ? m.tribe_age_suggest() : m.tribe_age_own({ age: ownVote })}
			</Button>
		{/if}
	</div>

	{#if opening.viewer}
		<div id={panelId} hidden={!isOpen}>
			{#if isOpen}
				<form
					class="flex flex-col gap-3"
					onsubmit={(event) => {
						event.preventDefault();
						if (hasNewChoice) send('PUT', { ageLevel: Number(chosen) });
					}}
				>
					<RadioGroup legend={m.tribe_age_question()} options={levels} bind:value={chosen} />
					<p class="m-0 text-fluid-xs text-muted">{m.tribe_age_rule()}</p>
					<div class="flex flex-wrap gap-2">
						<Button
							type="submit"
							size="sm"
							icon="i-lucide-check"
							aria-disabled={isSending || !hasNewChoice}
							class={isSending || !hasNewChoice ? 'opacity-50' : undefined}
						>
							{m.tribe_age_send()}
						</Button>
						{#if ownVote !== null}
							<Button variant="ghost" size="sm" icon="i-lucide-undo-2" aria-disabled={isSending} onclick={() => send('DELETE', {})}>
								{m.tribe_age_withdraw()}
							</Button>
						{/if}
					</div>
				</form>
			{/if}
		</div>
		<p role="status" class="m-0 text-fluid-sm text-error" class:sr-only={!hasFailed}>
			{hasFailed ? m.tribe_age_failed() : ''}
		</p>
	{/if}
</section>
