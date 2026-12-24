<script lang="ts">
import type { DisciplineHref } from '#lib/nav/disciplines.ts';
import type { WalkStep } from './discipline-slots.ts';

interface Props {
	discipline: DisciplineHref;
	picture: string;
	credoLabel: string;
	credo: string;
	credoId?: string;
	walkLabel: string;
	steps: readonly WalkStep[];
	deeper: string;
	background?: string;
}

let { discipline, picture, credoLabel, credo, credoId, walkLabel, steps, deeper, background }: Props = $props();
</script>

<div class="discipline-lead" id="discipline-lead" data-discipline={discipline.slice(1)}>
	<figure>
		<div class="lead-picture" data-read-aloud-skip>{@html picture}</div>
		<figcaption id={credoId}><span class="lead-label" data-read-aloud-skip>{credoLabel}</span> {credo}</figcaption>
	</figure>
	<ol class="lead-walk" aria-label={walkLabel}>
		{#each steps as step (step.href)}
			<li><a href={step.href}>{step.title}</a> <span>{step.line}</span></li>
		{/each}
	</ol>
	<h2 class="lead-deeper">{deeper}</h2>
	{#if background}<p class="lead-background">{background}</p>{/if}
</div>
