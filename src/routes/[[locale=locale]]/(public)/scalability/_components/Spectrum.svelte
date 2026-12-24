<script lang="ts">
/**
 * The architecture spectrum: the six reference architectures from a folder of files to two regions,
 * current Velociraptor in the middle as the one measured profile. Each card draws its parts as
 * glyphs, marks a part that appears with the move into it and lists what the move takes away, and
 * names the transition and its first criterion: why the part appears. Drawn in the build with
 * `svelte/server` and placed as HTML, so it costs the page's script nothing; the laboratory marks
 * the profile it evaluates through one attribute on the page (`data-selected`).
 *
 * The cards sit on a horizontal track; where the browser can tie an animation to scrolling, each
 * card settles into full size and colour as it reaches the middle (Scroll-Driven Spatial
 * Transformation, in its plain-CSS form, no WebGL). Without that, or with reduced motion, they
 * simply stand there: nothing is hidden behind the motion.
 */
import type { ScaleCopy, SpectrumColumn } from '../page-copy.ts';

let { columns, copy }: { columns: SpectrumColumn[]; copy: ScaleCopy } = $props();

/** Each node kind's glyph, drawn once in the sprite below. */
const GLYPH: Record<string, string> = {
	'browser-app': 'browser',
	'browser-worker': 'worker',
	'wasm-module': 'worker',
	'background-worker': 'worker',
	'app-server': 'server',
	'api-endpoint': 'server',
	'compute-service': 'server',
	'relational-db': 'database',
	'graph-db': 'graph',
	cache: 'cache',
	'object-storage': 'files',
	'external-service': 'service',
};
</script>

<svg class="sprite" aria-hidden="true" focusable="false" width="0" height="0">
	<defs>
		<symbol id="sa-browser" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 8h18" /></symbol>
		<symbol id="sa-files" viewBox="0 0 24 24"><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4" /></symbol>
		<symbol id="sa-worker" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" /></symbol>
		<symbol id="sa-server" viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="7" rx="1" /><rect x="4" y="13" width="16" height="7" rx="1" /><path d="M8 7.5h.01M8 16.5h.01" /></symbol>
		<symbol id="sa-database" viewBox="0 0 24 24"><ellipse cx="12" cy="6" rx="7" ry="3" /><path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3" /></symbol>
		<symbol id="sa-graph" viewBox="0 0 24 24"><circle cx="6" cy="6" r="2.5" /><circle cx="18" cy="8" r="2.5" /><circle cx="10" cy="18" r="2.5" /><path d="M8.2 7l7.4.6M7 8.3l2.2 7.3M16.6 10l-5 6" /></symbol>
		<symbol id="sa-cache" viewBox="0 0 24 24"><path d="M13 3L5 14h6l-1 7 8-11h-6z" /></symbol>
		<symbol id="sa-service" viewBox="0 0 24 24"><path d="M7 18h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 9a4.5 4.5 0 0 0 1 9z" /></symbol>
	</defs>
</svg>

<ol class="spectrum-track edge-fade" aria-label={copy.spectrumAria}>
	{#each columns as column, index (column.id)}
		<li class="spectrum-card" data-arch={column.id} data-current={column.current ? 'true' : undefined} id="profile-{column.id}">
			<span class="spectrum-step" aria-hidden="true">{index + 1}</span>
			<details open>
			<summary>
			<h3>{column.title}</h3>
			{#if column.current}
				<span class="tag" data-kind="observed">{copy.spectrumCurrent}</span>
			{:else}
				<span class="tag" data-kind="illustrative">{copy.spectrumIllustrative}</span>
			{/if}
			</summary>
			{#if column.into}
				<p class="spectrum-into">
					<span class="cell-label">{copy.spectrumWhy}</span>
					<span lang="en">{column.into.signal}</span>
					<span class="spectrum-strategies">{column.into.strategies.join(' · ')}</span>
				</p>
			{:else}
				<p class="spectrum-into"><span class="cell-label">{copy.spectrumStart}</span></p>
			{/if}
			<ul class="spectrum-parts" aria-label={copy.spectrumParts}>
				{#each column.nodes as node (node.id)}
					<li data-fresh={node.fresh ? 'true' : undefined} data-hypothetical={node.hypothetical ? 'true' : undefined}>
						<svg class="spectrum-glyph" aria-hidden="true" focusable="false"><use href="#sa-{GLYPH[node.kind] ?? 'service'}" /></svg>
						<span lang="en">{node.label}</span>
						{#if node.fresh}<span class="sr-only">({copy.spectrumAppears})</span>{/if}
						{#if node.hypothetical}<span class="sr-only">({copy.spectrumHypothetical})</span>{/if}
					</li>
				{/each}
			</ul>
			{#if column.gone.length > 0}
				<p class="spectrum-gone"><span class="cell-label">{copy.spectrumGone}</span> <span lang="en">{column.gone.join(', ')}</span></p>
			{/if}
			<p class="spectrum-standing">
				<strong>{column.standingUnits}</strong> {copy.spectrumStanding} · <strong>{column.regions}</strong> {copy.spectrumRegions}
			</p>
			</details>
		</li>
	{/each}
</ol>
<p class="legend">
	<span class="key" data-part="fresh"></span>{copy.spectrumAppears}
	<span class="key" data-part="hypothetical"></span>{copy.spectrumHypothetical}
</p>
