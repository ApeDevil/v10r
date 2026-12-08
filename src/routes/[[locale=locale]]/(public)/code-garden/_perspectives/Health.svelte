<script lang="ts">
/**
 * Health: the signals and what holds each (a gate, or a review question when no gate exists), the
 * gates and what they fail on, and the few figures this build reads itself. A figure the doctrine
 * reports from an earlier date is shown as reported, never as measured here.
 */
import { ReadAloud } from '#lib/components/composites/read-aloud/index.ts';
import type { GardenView } from './view.ts';

let { view }: { view: GardenView } = $props();
const copy = $derived(view.copy);
const doctrine = $derived(view.doctrine);
const [intro, ...rest] = $derived(doctrine.prose.health);
</script>

<section id="garden-signals" aria-labelledby="signals-heading">
	<ReadAloud target={['garden-signals']} labels={view.readAloud(copy.signalsHeading)}>
		<h2 id="signals-heading">{copy.signalsHeading}</h2>
	</ReadAloud>
	{#if intro}<p lang="en">{intro}</p>{/if}
	<div class="scroll">
		<table class="signals" lang="en">
			<thead>
				<tr>
					<th scope="col">{copy.signalsHeading}</th>
					<th scope="col">{copy.lookAt}</th>
					<th scope="col">{copy.heldBy}</th>
				</tr>
			</thead>
			<tbody>
				{#each doctrine.health as signal (signal.signal)}
					<tr>
						<th scope="row">{signal.signal}</th>
						<td>{signal.lookAt}</td>
						<td>
							{#if signal.heldBy}
								<span class="tag" data-kind="gate">{copy.tagGate}</span> <code>{signal.heldBy}</code>
							{:else}
								<span class="tag" data-kind="review">{copy.tagReview}</span>
							{/if}
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
</section>

<section aria-labelledby="gates-heading">
	<h2 id="gates-heading">{copy.gatesHeading}</h2>
	<div class="scroll">
		<table lang="en">
			<thead>
				<tr><th scope="col">{copy.gatesHeading}</th><th scope="col">{copy.failsWhen}</th></tr>
			</thead>
			<tbody>
				{#each doctrine.gates as gate (gate.gate)}
					<tr><th scope="row"><code>{gate.gate}</code></th><td>{gate.failsWhen}</td></tr>
				{/each}
			</tbody>
		</table>
	</div>
</section>

<section id="garden-evidence" aria-labelledby="evidence-heading">
	<ReadAloud target={['garden-evidence']} labels={view.readAloud(copy.readInBuild)}>
		<h2 id="evidence-heading">{copy.readInBuild}</h2>
	</ReadAloud>
	<ul class="figures">
		<li><span class="tag" data-kind="measured" data-read-aloud-skip>{copy.readInBuild}</span><strong>{view.measured.retentionRules}</strong> {copy.retentionRules}</li>
		<li><span class="tag" data-kind="measured" data-read-aloud-skip>{copy.readInBuild}</span><strong>{view.measured.gatesNamed}</strong> {copy.gatesNamed}</li>
		<li><span class="tag" data-kind="reported" data-read-aloud-skip>{copy.reported}</span><span lang="en">{view.reportedComments}</span></li>
	</ul>
	{#each rest as paragraph (paragraph)}
		<p lang="en">{paragraph}</p>
	{/each}
</section>
