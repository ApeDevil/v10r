<script lang="ts">
/** How to read the Atlas: its relationship lines and record marks, drawn with the stage's own notation. */
import AtlasMarks from './AtlasMarks.svelte';

const LINES = [
	{ type: 'builds_on', level: '', label: 'builds on', note: 'the arrow points at the foundation' },
	{ type: 'composes', level: 'required', label: 'composes, required', note: 'the diamond sits on the whole' },
	{
		type: 'composes',
		level: 'conditional',
		label: 'composes, conditional',
		note: 'part of it when its condition holds',
	},
	{ type: 'composes', level: 'optional', label: 'composes, optional', note: 'may be left out' },
	{ type: 'specializes', level: '', label: 'specializes', note: 'the triangle points at the general record' },
	{ type: 'references', level: '', label: 'references', note: 'context only, never a step' },
] as const;
</script>

<div class="key">
	<svg width="0" height="0" aria-hidden="true" class="defs"><AtlasMarks prefix="atlas-key" /></svg>
	<ul class="lines">
		{#each LINES as line (line.label)}
			<li>
				<svg viewBox="0 0 56 12" aria-hidden="true">
					<path class="relationship {line.type} {line.level}" d="M7,6 L49,6" />
				</svg>
				<span><strong>{line.label}</strong>: {line.note}</span>
			</li>
		{/each}
	</ul>
	<ul class="marks">
		<li><svg viewBox="-8 -8 16 16" aria-hidden="true"><circle class="mark deep" r="5" /></svg>pattern, deep card</li>
		<li><svg viewBox="-8 -8 16 16" aria-hidden="true"><circle class="mark" r="5" /></svg>pattern, light row</li>
		<li>
			<svg viewBox="-8 -8 16 16" aria-hidden="true"><polygon class="mark" points="5.4,3.1 0,6.2 -5.4,3.1 -5.4,-3.1 0,-6.2 5.4,-3.1" /></svg>principle
		</li>
		<li><svg viewBox="-8 -8 16 16" aria-hidden="true"><rect class="mark" x="-4.6" y="-4.6" width="9.2" height="9.2" rx="1.5" /></svg>workflow</li>
		<li>
			<svg viewBox="-8 -8 16 16" aria-hidden="true"><circle class="ring" r="7" /><circle class="mark deep" r="4.4" /></svg>demonstrated
		</li>
		<li><svg viewBox="-8 -8 16 16" aria-hidden="true"><circle class="mark free" r="5" /></svg>in no relationship</li>
	</ul>
</div>

<style>
	.key {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-3);
		font-size: 0.8125rem;
		line-height: 1.35;
	}
	.defs {
		position: absolute;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.lines {
		display: grid;
		gap: var(--spacing-2);
	}
	.lines li {
		display: grid;
		grid-template-columns: 3.5rem 1fr;
		gap: var(--spacing-2);
		align-items: center;
	}
	.lines svg {
		width: 3.5rem;
		height: 0.75rem;
		overflow: visible;
	}
	.marks {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-1) var(--spacing-3);
		color: var(--color-muted);
	}
	.marks li {
		display: inline-flex;
		align-items: center;
		gap: var(--spacing-1);
	}
	.marks svg {
		width: 1rem;
		height: 1rem;
	}
	.relationship {
		fill: none;
		stroke-width: 1.4;
	}
	.builds_on {
		stroke: var(--color-primary);
		marker-end: url(#atlas-key-arrow);
	}
	.composes {
		stroke: var(--color-accent);
		marker-start: url(#atlas-key-diamond);
	}
	.composes.conditional {
		stroke-dasharray: 6 3;
		marker-start: url(#atlas-key-diamond-open);
	}
	.composes.optional {
		stroke-dasharray: 1.5 3.5;
		stroke-linecap: round;
		marker-start: url(#atlas-key-diamond-open);
	}
	.specializes {
		stroke: var(--color-fg);
		marker-end: url(#atlas-key-triangle);
	}
	.references {
		stroke: var(--color-muted);
		stroke-dasharray: 1 3;
		marker-end: url(#atlas-key-open);
	}
	.mark {
		fill: var(--surface-1);
		stroke: var(--color-fg);
		stroke-width: 1.2;
	}
	.mark.deep {
		fill: var(--color-fg);
	}
	.mark.free {
		stroke: var(--color-muted);
	}
	.ring {
		fill: none;
		stroke: var(--color-fg);
		stroke-width: 0.7;
		opacity: 0.6;
	}
</style>
