<script lang="ts">
/**
 * Cultivation: the five stages every change passes through, drawn as a cycle that returns to its
 * start, and the bound the doctrine puts on growth. Drawn in the build (`+page.server.ts`).
 */
import { ReadAloud } from '#lib/components/composites/read-aloud/index.ts';
import type { GardenView } from './view.ts';

let { view }: { view: GardenView } = $props();
const copy = $derived(view.copy);
const doctrine = $derived(view.doctrine);
const [intro, ...rest] = $derived(doctrine.prose.cultivation);
const NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
</script>

<section id="garden-cycle" aria-labelledby="cycle-heading">
	<ReadAloud target={['garden-cycle']} labels={view.readAloud(copy.cycleHeading)}>
		<h2 id="cycle-heading">{copy.cycleHeading}</h2>
	</ReadAloud>
	{#if intro}<p lang="en">{intro}</p>{/if}
	<div class="plate">
		<ol class="cycle" aria-label={copy.cycleAria} lang="en">
			{#each doctrine.cultivation as stage, index (stage.stage)}
				<li class="stage">
					<p class="stage-name"><span class="numeral" aria-hidden="true">{NUMERALS[index]}</span>{stage.stage}</p>
					<p>{stage.does}</p>
					<span class="cell-label">{copy.doneWhen}</span>
					<p class="muted">{stage.doneWhen}</p>
				</li>
			{/each}
		</ol>
		<p class="return"><span class="i-lucide-refresh-cw" aria-hidden="true"></span>{copy.cycleReturn}</p>
	</div>
	{#each rest as paragraph (paragraph)}
		<p lang="en">{paragraph}</p>
	{/each}
</section>
