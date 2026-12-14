<script lang="ts">
/**
 * Resource pressure and what degrades, drawn in the build: the site's AI spend as a gauge with
 * the levels' enter and leave shares, each operation's mode at each level for a visitor without
 * an account and an account (asked of `serviceModeFor`, the function the server uses), and what
 * each dependency's failure changes, from the canonical page.
 */
import type { PressureView } from '../pressure.ts';

let { pressure }: { pressure: PressureView } = $props();
const words = $derived(pressure.words);
</script>

<section id="pressure" class="pressure" aria-labelledby="pressure-heading">
	<h2 id="pressure-heading">{words.heading}</h2>
	<p>{words.lead}</p>

	<p class="muted">{pressure.gauge}</p>
	<span class="stack gauge" role="img" aria-label={pressure.bands.map((band) => `${band.name} ${band.range}`).join(', ')}>
		{#each pressure.bands as band (band.level)}
			<span class="part" data-part={band.level} style:--w={band.width}></span>
		{/each}
		{#each pressure.leaves as leave (leave.text)}
			<span class="marker" style:--at={leave.at}></span>
		{/each}
	</span>
	<ul class="legend gauge-legend">
		{#each pressure.bands as band (band.level)}
			<li><span class="key" data-part={band.level}></span>{band.name} · {band.range}</li>
		{/each}
		<li><span class="key" data-part="unknown"></span>{words.unknown}</li>
	</ul>
	<p class="muted">{pressure.leaveNote} {pressure.fresh} {pressure.unknownNote}</p>

	<h3>{words.matrix}</h3>
	<p class="muted">{words.matrixNote}</p>
	<div class="scroll">
		<table class="modes">
			<thead>
				<tr>
					<th scope="col">{words.operation}</th>
					{#each pressure.levels as level (level.level)}<th scope="col">{level.name}</th>{/each}
				</tr>
			</thead>
			<tbody>
				{#each pressure.rows as row (row.operation)}
					<tr>
						<th scope="row"><code lang="en">{row.operation}</code> <span class="tag" data-kind={row.criticality.level}>{row.criticality.name}</span></th>
						{#each row.cells as cell, index (index)}
							<td>
								<span class="tag" data-kind={cell.public.mode} title={words.public}>{cell.public.name}</span>
								<span class="tag" data-kind={cell.account.mode} title={words.account}>{cell.account.name}</span>
							</td>
						{/each}
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
	<p class="legend">{words.public} · {words.account}</p>

	<h3>{words.dependencies}</h3>
	<div class="scroll">
		<table>
			<thead>
				<tr>
					<th scope="col">{words.dependency}</th>
					<th scope="col">{words.reading}</th>
					<th scope="col">{words.optionalWork}</th>
					<th scope="col">{words.bound}</th>
					<th scope="col">{words.held}</th>
					<th scope="col">{words.status}</th>
				</tr>
			</thead>
			<tbody>
				{#each pressure.dependencies as row (row.dependency)}
					<tr>
						<th scope="row" lang="en">{row.dependency}</th>
						<td lang="en">{row.reading}</td>
						<td lang="en">{row.optional}</td>
						<td lang="en">{row.boundKept}</td>
						<td lang="en"><code>{row.heldBy}</code></td>
						<td><span class="tag" data-kind={row.status.kind}>{row.status.name}</span></td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
	<p><a href={pressure.links.ced}>{words.ced}</a> · <a href={pressure.links.assurance}>{words.assurance}</a></p>
</section>
