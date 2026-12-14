<script lang="ts">
import type { AssuranceView } from './view.ts';

let { view }: { view: AssuranceView } = $props();
const copy = $derived(view.copy);
const SIDES = [
	{ side: 'threats', label: 'btThreats', items: ['btCrawl', 'btRender', 'btPrice'] },
	{ side: 'prevent', label: 'btPrevent', items: ['btStatic', 'btBounded', 'btContract'] },
	{ side: 'event', label: 'btEvent', items: ['btTopEvent'] },
	{ side: 'mitigate', label: 'btMitigate', items: ['btSpendLimit', 'btWatchdog'] },
	{ side: 'consequences', label: 'btConsequences', items: ['btBill', 'btPaused'] },
] as const;
</script>

<section id="bow-tie" aria-labelledby="bowtie-heading">
	<h2 id="bowtie-heading" data-narration="always">{copy.btHeading}</h2>
	<figure class="figure">
		<ol class="bowtie" data-read-aloud-skip>
			{#each SIDES as side (side.side)}
				<li data-side={side.side}>
					<p class="cell-label">{copy[side.label]}</p>
					<ul>
						{#each side.items as item (item)}<li>{copy[item]}</li>{/each}
					</ul>
				</li>
			{/each}
		</ol>
		<figcaption>
			{copy.btCaption}
			<span class="illustrative">{copy.btGround}</span>
			{#if view.hrefs.costSafety}<a href={view.hrefs.costSafety.href}>{view.hrefs.costSafety.title}</a>{/if}
		</figcaption>
	</figure>
</section>
