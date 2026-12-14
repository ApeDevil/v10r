<script lang="ts">
import ClaimTree from './ClaimTree.svelte';
import TestingPyramid from './TestingPyramid.svelte';
import TraceMatrix from './TraceMatrix.svelte';
import type { AssuranceView } from './view.ts';

let { view }: { view: AssuranceView } = $props();
const copy = $derived(view.copy);
const doctrine = $derived(view.doctrine);
</script>

<TestingPyramid {view} />

<ClaimTree {view} />

<TraceMatrix {view} />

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
