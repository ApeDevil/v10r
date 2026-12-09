<script lang="ts">
/**
 * A Read aloud control: a quiet ghost button in the corner of the text it reads. Given children (the
 * text's heading), it draws them and the control on one row; without, only the control, for a slot
 * such as PageHeader's actions. It holds no state of its own: `attachReadAloud` (`#lib/read-aloud/
 * attach.ts`) reveals it once script runs and switches `data-read-aloud-state`, and these styles
 * show the icon, words and name of that state. Without script it stays hidden.
 *
 * The styles are global under `.read-aloud`, so a control drawn in the build (`svelte/server`) and
 * placed as HTML looks the same, as long as the page also places one directly and so loads them.
 */
import type { Snippet } from 'svelte';
import { Button } from '#lib/components/primitives/button/index.ts';
import type { ReadAloudLabels } from '#lib/read-aloud/labels.ts';

interface Props {
	/** The ids of the elements it reads, in reading order. */
	target: readonly string[];
	labels: ReadAloudLabels;
	children?: Snippet;
}

let { target, labels, children }: Props = $props();
</script>

{#snippet control()}
	<Button
		variant="ghost"
		size="sm"
		type="button"
		class="read-aloud"
		hidden
		aria-label={labels.name}
		data-read-aloud={target.join(' ')}
		data-read-aloud-state="idle"
		data-read-aloud-name={labels.name}
		data-read-aloud-stop-name={labels.stopName}
		data-read-aloud-unavailable-name={labels.unavailableName}
	>
		<span class="i-lucide-play" data-when="idle unavailable" aria-hidden="true"></span>
		<span class="i-lucide-square" data-when="reading" aria-hidden="true"></span>
		<span class="words" data-when="idle">{labels.action}</span>
		<span class="words" data-when="reading">{labels.stop}</span>
		<span class="words" data-when="unavailable">{labels.noVoice}</span>
	</Button>
{/snippet}

{#if children}
	<div class="read-aloud-head">
		{@render children()}
		{@render control()}
	</div>
{:else}
	{@render control()}
{/if}

<style>
	:global(.read-aloud-head) {
		display: flex;
		align-items: center;
		gap: var(--spacing-3);
		container-type: inline-size;
	}
	:global(.read-aloud-head > :first-child) {
		flex: 1;
		min-width: 0;
		margin-block: 0;
	}
	:global(.read-aloud) {
		gap: var(--spacing-2);
		flex-shrink: 0;
		color: var(--color-muted);
		white-space: nowrap;
	}
	:global(.read-aloud:hover),
	:global(.read-aloud[data-read-aloud-state='reading']) {
		color: var(--color-fg);
	}
	:global(.read-aloud[aria-disabled='true']) {
		opacity: 0.6;
	}
	:global(.read-aloud[hidden]),
	:global(.read-aloud [data-when]) {
		display: none;
	}
	:global(.read-aloud[data-read-aloud-state='idle'] [data-when~='idle']),
	:global(.read-aloud[data-read-aloud-state='reading'] [data-when~='reading']),
	:global(.read-aloud[data-read-aloud-state='unavailable'] [data-when~='unavailable']) {
		display: inline-block;
	}
	/* Narrow text: the icon alone; the accessible name still says what it reads. */
	@container (max-width: 26rem) {
		:global(.read-aloud .words) {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
		}
	}
	@media (pointer: coarse) {
		:global(.read-aloud) {
			min-width: 2.75rem;
			min-height: 2.75rem;
		}
	}
</style>
