<script lang="ts">
/**
 * Resource-adaptive operation, at the end of Contracts: the bounds of a scarce resource as nested
 * layers from the request to the provider, each with where it counts and how far it has come, and
 * the work that waits for a reader's intent. Read in the build from the canonical page's section.
 */
import type { CedView } from './view.ts';

let { view }: { view: CedView } = $props();
const words = $derived(view.copy.adaptation);
const adaptation = $derived(view.adaptation);
const scopeKind = { 'per instance': 'instance', shared: 'shared', 'at the provider': 'outside' } as const;
</script>

<section id="budgets" aria-labelledby="budgets-heading">
	<h2 id="budgets-heading">{view.titles.budgets}</h2>
	<p class="muted lead">{words.intro}</p>

	<p class="muted">{words.records}</p>
	<ul class="records">
		{#each adaptation.records as record (record.id)}
			<li>
				<a href={record.href} lang="en">{record.title}</a>
				<span class="muted">{record.kind} · {view.copy.page.patternsMaturity} {record.maturity}</span>
				<p lang="en">{record.why}</p>
			</li>
		{/each}
	</ul>

	<h3>{words.layers}</h3>
	<p class="muted">{words.layersNote}</p>
	<ol class="layers">
		{#each adaptation.layers as layer, depth (layer.layer)}
			<li style="--depth: {depth}" data-kind={scopeKind[layer.scope.kind]}>
				<strong lang="en">{layer.layer}</strong>
				<span class="tag" data-kind={scopeKind[layer.scope.kind]}>{layer.scope.name}</span>
				<span class="tag" data-kind={layer.status.kind}>{layer.status.name}</span>
				<p lang="en">{layer.bound}</p>
				<p class="muted">{words.enforced}: <code lang="en">{layer.enforcedBy}</code></p>
			</li>
		{/each}
	</ol>
	<p><a href={view.hrefs.pressure}>{words.pressure}</a></p>

	<h3>{words.intent}</h3>
	<p class="muted">{words.intentNote}</p>
	<div class="scroll">
		<table>
			<thead>
				<tr>
					<th scope="col">{words.work}</th>
					<th scope="col">{words.waits}</th>
					<th scope="col">{words.measured}</th>
					<th scope="col">{view.copy.allocation.status}</th>
				</tr>
			</thead>
			<tbody>
				{#each adaptation.intent as row (row.work)}
					<tr>
						<th scope="row" lang="en">{row.work}</th>
						<td lang="en">{row.waitsFor}</td>
						<td lang="en">{row.measured}</td>
						<td><span class="tag" data-kind={row.status.kind}>{row.status.name}</span></td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
	{#if view.hrefs.adaptation}<p><a href={view.hrefs.adaptation}>{words.method}</a></p>{/if}
</section>
