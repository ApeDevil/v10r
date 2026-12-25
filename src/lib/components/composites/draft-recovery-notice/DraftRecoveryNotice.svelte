<script lang="ts">
/**
 * The offer of a stored form draft (`state/form-draft.svelte.ts`): restore it or discard it.
 * Never shown for a draft that equals the form, and never applied without a click. Fields that got
 * a newer value since are listed with the drafted text and replaced only by their own button.
 */

import { Alert } from '#lib/components/composites/alert/index.ts';
import { Button } from '#lib/components/primitives/index.ts';
import { formatRelative } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { page } from '$app/state';

interface Props {
	savedAt: number;
	/** Whether the draft holds anything that fits without replacing a newer value. */
	restorable: boolean;
	/** The fields with a newer value: their label and what the draft says. */
	contested: { label: string; drafted: string }[];
	onrestore: () => void;
	onreplace: () => void;
	ondiscard: () => void;
}

let { savedAt, restorable, contested, onrestore, onreplace, ondiscard }: Props = $props();

const savedLabel = $derived(formatRelative(new Date(savedAt), page.data.locale));
</script>

<Alert variant="info" title={m.composites_draft_found_title()}>
	{#snippet children()}
		<p>{m.composites_draft_found_description({ saved: savedLabel })}</p>
		{#if contested.length > 0}
			<p>{m.composites_draft_contested()}</p>
			<ul>
				{#each contested as { label, drafted } (label)}
					<li><strong>{label}</strong>: <span class="drafted">{drafted}</span></li>
				{/each}
			</ul>
		{/if}
		<div class="draft-actions">
			{#if restorable}
				<Button size="sm" onclick={onrestore}>{m.composites_draft_restore()}</Button>
			{/if}
			{#if contested.length > 0}
				<Button size="sm" variant="outline" onclick={onreplace}>{m.composites_draft_replace()}</Button>
			{/if}
			<Button size="sm" variant="outline" onclick={ondiscard}>{m.composites_draft_discard()}</Button>
		</div>
	{/snippet}
</Alert>

<style>
	.drafted {
		overflow-wrap: anywhere;
		white-space: pre-wrap;
	}

	.draft-actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2);
		margin-top: var(--spacing-3);
	}
</style>
