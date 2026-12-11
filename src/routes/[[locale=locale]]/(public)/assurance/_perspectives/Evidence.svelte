<script lang="ts">
import type { AssuranceView } from './view.ts';

let { view }: { view: AssuranceView } = $props();
const copy = $derived(view.copy);
const doctrine = $derived(view.doctrine);
</script>

<section aria-labelledby="evidence-heading">
	<h2 id="evidence-heading">{copy.evidenceHeading}</h2>
	<div class="scroll">
		<table lang="en">
			<thead>
				<tr>
					<th scope="col">{copy.evidence}</th>
					<th scope="col">{copy.heldBy}</th>
					<th scope="col">{copy.covers}</th>
					<th scope="col">{copy.leavesOpen}</th>
				</tr>
			</thead>
			<tbody>
				{#each doctrine.evidence as row (row.evidence)}
					<tr>
						<th scope="row">
							{row.evidence}
							<span class="tag" data-kind={row.question} lang={view.locale}>{copy[row.question]}</span>
						</th>
						<td><code>{row.heldBy}</code></td>
						<td>{row.covers}</td>
						<td>{row.leavesOpen}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
</section>

<section aria-labelledby="maturity-heading">
	<h2 id="maturity-heading">{copy.maturityHeading}</h2>
	{#each doctrine.maturity as paragraph (paragraph)}
		<p lang="en">{paragraph}</p>
	{/each}
	<h3 id="records-heading">{copy.recordsHeading}</h3>
	<p class="muted">{copy.recordsNote}</p>
	<ul class="records">
		{#each view.records as record (record.id)}
			<li>
				<a href={record.href}>{record.title}</a>
				<span class="tag" data-kind="kind" lang="en">{record.kind}</span>
				<span class="tag" data-kind="maturity" lang="en">{record.maturity}</span>
			</li>
		{/each}
	</ul>
</section>
