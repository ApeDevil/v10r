<script lang="ts">
/**
 * Cost exposure: each failure mode with the growth class it has unbounded, the records and contracts
 * that bound it here, and the audit's findings for it; then the growth classes as a ladder. The
 * amplification examples follow, loaded in the browser (`+page.svelte`).
 */
import type { CedView } from './view.ts';

let { view }: { view: CedView } = $props();
const words = $derived(view.copy.perspectives);
const page = $derived(view.copy.page);
</script>

<p class="muted lead">{words.expIntro}</p>
<div class="scroll">
	<table class="map">
		<thead>
			<tr>
				<th scope="col">{words.mode}</th>
				<th scope="col">{words.growth}</th>
				<th scope="col">{words.records}</th>
				<th scope="col">{words.contracts}</th>
				<th scope="col">{words.findings}</th>
			</tr>
		</thead>
		<tbody>
			{#each view.exposure as mode (mode.id)}
				<tr>
					<th scope="row">
						{mode.name}
						{#if mode.example}<a class="muted" href="#amplification">{words.example}</a>{/if}
					</th>
					<td><span class="growth" data-defect={mode.defect ? 'true' : undefined} lang="en">{mode.growth}</span></td>
					<td>
						{#each mode.records as record (record.href)}<a class="record" href={record.href} lang="en">{record.title}</a>{/each}
					</td>
					<td>
						{#each mode.contracts as contract (contract.name)}<code class="contract" title={contract.where}>{contract.name}</code>{:else}<span class="muted">{words.noContract}</span>{/each}
					</td>
					<td>
						<details>
							<summary class="pips">
								{#each mode.findings as finding (finding.number)}
									<span class="pip" data-state={finding.state} data-severity={finding.severity}>{finding.number}</span>
								{/each}
							</summary>
							<ul class="finding-list" lang="en">
								{#each mode.findings as finding (finding.number)}
									<li><span class="pip" data-state={finding.state} data-severity={finding.severity}>{finding.number}</span> {finding.finding} <span class="muted">({finding.severity}, <span>{words[finding.state]}</span>)</span></li>
								{/each}
							</ul>
						</details>
					</td>
				</tr>
			{/each}
		</tbody>
	</table>
</div>
<p class="legend muted">
	<span class="pip" data-state="fixed">#</span>{words.fixed}
	<span class="pip" data-state="accepted">#</span>{words.accepted}
	<span class="pip" data-state="open">#</span>{words.open}
	· {words.expLegend}
	{#if view.hrefs.inventory}<a href={view.hrefs.inventory}>{words.inventory}</a>{/if}
</p>

<section id="complexity" aria-labelledby="complexity-heading">
	<h2 id="complexity-heading">{view.titles.complexity}</h2>
	<p class="muted">{page.complexityIntro}</p>
	<ol class="ladder" lang="en">
		{#each view.discipline.growth as row, index (row.growth)}
			<li data-defect={row.defect ? 'true' : undefined} style="--rung: {index}">
				<span class="growth" data-defect={row.defect ? 'true' : undefined}>{row.growth}</span>
				<span>{row.meaning}{#if row.defect} <span class="tag" data-kind="defect" lang={null}>{page.complexityDefect}</span>{/if}</span>
				<span class="muted">{row.example}</span>
			</li>
		{/each}
	</ol>
	<p class="muted">{page.complexityNote}</p>
</section>
