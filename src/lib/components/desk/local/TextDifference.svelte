<!--
@component
Two texts side by side, or below each other where there is little room, with what differs marked. Equal parts are left out.
-->
<script lang="ts">
import * as m from '#lib/paraglide/messages.js';
import { type ShownLine, textDifferences } from './text-difference.ts';

interface Props {
	left: { heading: string; text: string };
	right: { heading: string; text: string };
}

let { left, right }: Props = $props();

const found = $derived(textDifferences(left.text, right.text));
const lines = $derived(found.rows.filter(({ kind }) => kind !== 'skipped').length);
</script>

{#snippet line(shown: ShownLine | null, heading: string)}
	<div class="line" class:absent={!shown} data-side={heading}>
		{#if shown}
			<span class="number" aria-hidden="true">{shown.number}</span>
			<span class="text">{#each shown.parts as { text, marked }}{#if marked}<mark>{text}</mark>{:else}{text}{/if}{/each}</span>
		{/if}
	</div>
{/snippet}

<div class="difference" role="group" aria-label={m.workspace_local_text_differences()} data-testid="text-difference">
	{#if found.rows.length === 0}
		<p>{m.workspace_local_differences_same()}</p>
	{:else}
		<div class="rows">
			<strong>{left.heading}</strong>
			<strong>{right.heading}</strong>
			{#each found.rows as row}
				{#if row.kind === 'skipped'}
					<div class="skipped" aria-hidden="true">⋯</div>
				{:else}
					{@render line(row.left, left.heading)}
					{@render line(row.right, right.heading)}
				{/if}
			{/each}
		</div>
		{#if found.cut}<p>{m.workspace_local_differences_more({ count: lines })}</p>{/if}
	{/if}
</div>

<style>
	.difference {
		container-type: inline-size;
		width: 100%;
		font-size: var(--text-fluid-xs);
	}

	.rows {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		max-height: 16rem;
		overflow: auto;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-md);
	}

	strong,
	.line {
		padding: var(--spacing-1) var(--spacing-2);
	}

	strong {
		position: sticky;
		top: 0;
		background: var(--color-bg);
		border-bottom: 1px solid var(--color-border);
	}

	.line {
		display: flex;
		gap: var(--spacing-2);
		min-height: 1.6em;
		font-family: var(--font-mono);
	}

	.absent {
		background: color-mix(in srgb, var(--color-muted) 12%, transparent);
	}

	.number {
		min-width: 1.5em;
		color: var(--color-muted);
		text-align: end;
		user-select: none;
	}

	.text {
		min-width: 0;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	mark {
		color: var(--color-fg);
		background: color-mix(in srgb, var(--color-warning) 35%, transparent);
		border-radius: var(--radius-sm);
	}

	.skipped {
		grid-column: 1 / -1;
		color: var(--color-muted);
		text-align: center;
	}

	p {
		margin: var(--spacing-1) 0 0;
	}

	@container (max-width: 32rem) {
		.rows {
			grid-template-columns: minmax(0, 1fr);
		}

		strong,
		.absent {
			display: none;
		}

		.line::before {
			flex: none;
			width: 6em;
			color: var(--color-muted);
			content: attr(data-side);
			overflow-wrap: anywhere;
		}
	}
</style>
