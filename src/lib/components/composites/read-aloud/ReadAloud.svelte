<script lang="ts">
/**
 * A Read aloud control: a quiet ghost button in the corner of the text it reads. Given children (the
 * text's heading), it draws them and the control on one row; without, only the control, for a slot
 * such as PageHeader's actions. It holds no state of its own: `attachReadAloud` (`#lib/read-aloud/
 * attach.ts`) reveals it once script runs and switches `data-read-aloud-state`, and these styles
 * show the icon, words and name of that state. Without script it stays hidden.
 *
 * The styles are one shared sheet (`read-aloud.css`), loaded by this component and by
 * `MarkdownProse`, so a control drawn in the build (`svelte/server`, the markdown pipeline) and
 * placed as HTML looks the same as one placed here.
 */
import './read-aloud.css';
import type { Snippet } from 'svelte';
import { Button } from '#lib/components/primitives/button/index.ts';
import type { ReadAloudLabels } from '#lib/read-aloud/labels.ts';

interface Props {
	/** The ids of the elements it reads, in reading order. */
	target: readonly string[];
	labels: ReadAloudLabels;
	/** It reads a whole document from its title on ("Listen to document"), not one section. */
	whole?: boolean;
	children?: Snippet;
}

let { target, labels, whole = false, children }: Props = $props();
</script>

{#snippet control()}
	<Button
		variant="ghost"
		size="sm"
		type="button"
		class="read-aloud"
		hidden
		data-read-aloud={target.join(' ')}
		data-read-aloud-whole={whole ? '' : undefined}
		data-read-aloud-name={labels.name}
		data-read-aloud-stop-name={labels.stopName}
		data-read-aloud-unavailable-name={labels.unavailableName}
	>
		<span class="i-lucide-play" data-when="idle" aria-hidden="true"></span>
		<span class="i-lucide-settings-2" data-when="unavailable" aria-hidden="true"></span>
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
