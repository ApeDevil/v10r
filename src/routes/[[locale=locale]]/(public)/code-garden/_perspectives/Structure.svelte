<script lang="ts">
/**
 * Structure: the tree a reader walks from repository to variable, following one real fact down, and
 * the graph beside it: who imports the owner of that fact. Every edge is one the code has
 * (`self-expressive-doctrine.test.ts`). The drawing is static SVG; the list under it says the same.
 */
import { ReadAloud } from '#lib/components/composites/read-aloud/index.ts';
import { type GardenView, shortPath } from './view.ts';

let { view }: { view: GardenView } = $props();
const copy = $derived(view.copy);
const doctrine = $derived(view.doctrine);
const [treeProse, graphProse] = $derived(doctrine.prose.structure);

const ROW = 56;
const sources = $derived([...new Set(doctrine.edges.map((edge) => edge.from))]);
const targets = $derived([...new Set(doctrine.edges.map((edge) => edge.to))]);
const height = $derived(Math.max(sources.length, targets.length) * ROW);
/** Targets sit centred against the sources. */
const targetY = (index: number) => (height - targets.length * ROW) / 2 + index * ROW + ROW / 2;
const sourceY = (index: number) => index * ROW + ROW / 2;
</script>

<section id="garden-levels" aria-labelledby="levels-heading">
	<ReadAloud target={['garden-levels']} labels={view.readAloud(copy.levelsHeading)}>
		<h2 id="levels-heading">{copy.levelsHeading}</h2>
	</ReadAloud>
	{#if treeProse}<p lang="en">{treeProse}</p>{/if}
	<ol class="levels" lang="en">
		{#each doctrine.levels as level, index (level.level)}
			<li style="--rung: {index}">
				<span class="level-name">{level.level}</span>
				<code data-read-aloud-skip>{level.example}</code>
				<span class="muted">{level.tells}</span>
			</li>
		{/each}
	</ol>
</section>

<section aria-labelledby="graph-heading">
	<h2 id="graph-heading">{copy.graphHeading}</h2>
	{#if graphProse}<p lang="en">{graphProse}</p>{/if}
	<div class="plate">
		<svg class="graph" viewBox="0 0 720 {height}" role="img" aria-label={copy.graphAria}>
			<defs>
				<marker id="garden-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" orient="auto">
					<path d="M0,0 L8,4 L0,8 z" class="arrowhead" />
				</marker>
			</defs>
			{#each doctrine.edges as edge (edge.from + edge.to)}
				{@const y1 = sourceY(sources.indexOf(edge.from))}
				{@const y2 = targetY(targets.indexOf(edge.to))}
				<path class="edge" d="M300,{y1} C370,{y1} 370,{y2} 436,{y2}" marker-end="url(#garden-arrow)" />
			{/each}
			{#each sources as source, index (source)}
				<g class="node">
					<rect x="0" y={sourceY(index) - 18} width="300" height="36" rx="3" />
					<text x="12" y={sourceY(index) + 5}>{shortPath(source)}</text>
				</g>
			{/each}
			{#each targets as target, index (target)}
				<g class="node" data-owner>
					<rect x="440" y={targetY(index) - 18} width="280" height="36" rx="3" />
					<text x="452" y={targetY(index) + 5}>{shortPath(target)}</text>
				</g>
			{/each}
		</svg>
		<ul class="edges" lang="en">
			{#each doctrine.edges as edge (edge.from + edge.to)}
				<li><code>{edge.from}</code> → <code>{edge.to}</code><span class="muted">{edge.why}</span></li>
			{/each}
		</ul>
		<p class="return"><span class="i-lucide-shield-check" aria-hidden="true"></span>{copy.graphChecked}</p>
	</div>
</section>
