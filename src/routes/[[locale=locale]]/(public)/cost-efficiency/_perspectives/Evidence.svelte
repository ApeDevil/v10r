<script lang="ts">
/**
 * Evidence: the incident as billed, the local crawl before and after, the audit's findings by
 * state and what adopting projects reported back, each labelled with its kind and its source, and
 * what is not known. Every figure is read from the document that records it, at build time.
 */
import type { CedView } from './view.ts';

let { view }: { view: CedView } = $props();
const words = $derived(view.copy.perspectives);
const evidence = $derived(view.evidence);
</script>

<p class="muted lead">{words.evIntro}</p>

<section aria-labelledby="incident-heading" class="evidence">
	<h3 id="incident-heading">{words.incident}</h3>
	<p><span class="tag" data-kind="observed">{words.kindObserved}</span> <span class="muted">{words.source}: {#if view.hrefs.safety}<a href={view.hrefs.safety}><code>docs/stack/ops/cost-safety.md</code></a>{:else}<code>docs/stack/ops/cost-safety.md</code>{/if}</span></p>
	<div class="scroll">
		<table class="bars">
			<thead>
				<tr>
					<th scope="col">{words.period}</th>
					<th scope="col">{words.invocations}</th>
					<th scope="col">{words.cpu}</th>
					<th scope="col">{words.transfer}</th>
					<th scope="col">{words.billed}</th>
				</tr>
			</thead>
			<tbody>
				{#each evidence.incident as row (row.period)}
					<tr>
						<th scope="row" lang="en">{row.period}</th>
						{#each [row.invocations, row.cpu, row.transfer, row.billed] as cell, index (index)}
							<td><span class="bar" style="--share: {cell.share}"></span>{cell.text}</td>
						{/each}
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
</section>

<section id="units" aria-labelledby="units-heading" class="evidence">
	<h3 id="units-heading">{view.copy.adaptation.units}</h3>
	<p><span class="tag" data-kind="observed">{view.copy.adaptation.billed}</span> <span class="muted">{view.copy.adaptation.unitsNote} {words.source}: {#if view.hrefs.adaptation}<a href={view.hrefs.adaptation}><code>docs/foundation/cost-efficient-design.md</code></a>{:else}<code>docs/foundation/cost-efficient-design.md</code>{/if}</span></p>
	<div class="scroll">
		<table class="bars">
			<thead>
				<tr>
					<th scope="col">{view.copy.adaptation.day}</th>
					<th scope="col">{words.invocations}</th>
					<th scope="col">{words.cpu}</th>
					<th scope="col">{view.copy.adaptation.origin}</th>
					<th scope="col">{view.copy.adaptation.cpuPerRun}</th>
					<th scope="col">{view.copy.adaptation.originPerRun}</th>
				</tr>
			</thead>
			<tbody>
				{#each view.adaptation.days as row (row.day)}
					<tr>
						<th scope="row" lang="en">{row.day}{#if row.provisional} <span class="tag" data-kind="unknown">{view.copy.adaptation.provisional}</span>{/if}</th>
						{#each [row.invocations, row.cpu, row.origin, row.cpuPerRun, row.originPerRun] as cell, index (index)}
							<td><span class="bar" style="--share: {cell.share}"></span>{cell.text}</td>
						{/each}
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
</section>

<section aria-labelledby="crawl-heading" class="evidence">
	<h3 id="crawl-heading">{words.crawl}</h3>
	<p><span class="tag" data-kind="local">{words.kindLocal}</span> <span class="muted">{words.source}: {#if view.hrefs.discipline}<a href={view.hrefs.discipline}><code>docs/foundation/cost-efficient-design.md</code></a>{:else}<code>docs/foundation/cost-efficient-design.md</code>{/if}</span></p>
	<div class="scroll">
		<table class="bars">
			<thead>
				<tr>
					<th scope="col">{words.walk}</th>
					<th scope="col">{words.runs}</th>
					<th scope="col">{words.fnCpu}</th>
					<th scope="col">{words.bytes}</th>
				</tr>
			</thead>
			<tbody>
				{#each evidence.walks as row (row.walk + row.phase)}
					<tr data-phase={row.phase.startsWith('before') ? 'before' : 'after'}>
						<th scope="row" lang="en">{row.walk} · {row.phase}</th>
						{#each [row.runs, row.cpu, row.bytes] as cell, index (index)}
							<td><span class="bar" style="--share: {cell.share}"></span>{cell.text}</td>
						{/each}
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
	<p class="muted">{words.scale}</p>
</section>

<section aria-labelledby="findings-heading" class="evidence">
	<h3 id="findings-heading">{words.findingsByState}</h3>
	<p><span class="tag" data-kind="audit">{words.kindAudit}</span> {#if view.hrefs.inventory}<span class="muted">{words.source}: <a href={view.hrefs.inventory}><code>docs/foundation/cost-exposure-inventory.md</code></a></span>{/if}</p>
	<p class="stack" aria-hidden="true">
		{#each evidence.states as state (state.state)}<span data-state={state.state} style="--share: {state.share}"></span>{/each}
	</p>
	<ul class="stack-key">
		{#each evidence.states as state (state.state)}<li><span class="pip" data-state={state.state}>{state.count}</span> {state.name}</li>{/each}
	</ul>
</section>

<section aria-labelledby="adoption-heading" class="evidence">
	<h3 id="adoption-heading">{words.adoption}</h3>
	<p><span class="tag" data-kind="adoption">{words.kindAdoption}</span> <span class="muted">{words.adoptionBody}{#if view.hrefs.adoption} {words.source}: <a href={view.hrefs.adoption}><code>docs/foundation/cost-efficient-design-adoption.md</code></a>{/if}</span></p>
	<div class="scroll">
		<table>
			<thead>
				<tr>
					<th scope="col">{words.case}</th>
					<th scope="col">{words.lesson}</th>
					<th scope="col">{words.measured}</th>
					<th scope="col">{words.scope}</th>
				</tr>
			</thead>
			<tbody lang="en">
				{#each evidence.adoption as row, index (index)}
					<tr>
						<th scope="row">{#if row.href}<a href={row.href} rel="noopener">{row.case}</a>{:else}{row.case}{/if}</th>
						<td>{row.lesson}</td>
						<td>{row.measured}</td>
						<td>{row.scope}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
</section>

<section aria-labelledby="unknown-heading" class="evidence">
	<h3 id="unknown-heading">{words.kindUnknown}</h3>
	<p><span class="tag" data-kind="unknown">{words.kindUnknown}</span> {words.unknownBody}</p>
</section>
