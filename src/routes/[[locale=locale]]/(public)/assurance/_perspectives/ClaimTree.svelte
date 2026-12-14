<script lang="ts">
import { STATUS_COPY, STATUS_MARK } from './trace-status.ts';
import type { AssuranceView } from './view.ts';

let { view }: { view: AssuranceView } = $props();
const copy = $derived(view.copy);
const tree = $derived(view.figures.claimTree);
const label = (ref: string) => `E${tree.evidence.findIndex((entry) => entry.ref === ref) + 1}`;
</script>

<section id="claims" aria-labelledby="claims-heading">
	<h2 id="claims-heading">{copy.caHeading}</h2>
	<figure class="figure">
		<div class="gsn" data-read-aloud-skip>
			<div class="gsn-top">
				<p class="gsn-node" data-node="claim">
					<span class="cell-label">{copy.caClaim} G1</span>{copy.caTop}
				</p>
				<p class="gsn-node" data-node="context">
					<span class="cell-label">{copy.caContext} C1</span>{copy.caScope}
				</p>
			</div>
			<p class="gsn-node" data-node="argument">
				<span class="cell-label">{copy.caArgument} S1</span>{copy.caStrategy}
			</p>
			<ol class="gsn-claims">
				{#each tree.claims as claim, index (claim.key)}
					<li class="gsn-node" data-node="claim">
						<span class="cell-label">{copy.caClaim} G{index + 2} · <code lang="en">{claim.key}</code></span>
						<span lang="en">{claim.text}</span>
						<span class="trace" data-status={claim.status}
							><span aria-hidden="true">{STATUS_MARK[claim.status]}</span>
							{copy[STATUS_COPY[claim.status]]}{#each claim.by as ref (ref)}{` · ${label(ref)}`}{/each}</span
						>
					</li>
				{/each}
			</ol>
			<ul class="gsn-evidence">
				{#each tree.evidence as entry, index (entry.ref)}
					<li class="gsn-node" data-node="evidence">
						<span class="cell-label">{copy.caEvidence} E{index + 1}</span>
						<code lang="en">{entry.ref}</code>
						<span lang="en">{entry.kind} · {entry.result}</span>
						{#if entry.fresh}· {copy.caFresh}{:else}· {copy.stStale}{/if}
					</li>
				{/each}
			</ul>
			{#if tree.href}<p><a href={tree.href}>{copy.caOpen}</a></p>{/if}
		</div>
		<figcaption>{copy.caCaption}</figcaption>
	</figure>
</section>
