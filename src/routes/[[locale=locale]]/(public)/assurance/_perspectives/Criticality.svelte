<script lang="ts">
/**
 * Criticality, privacy and financial safety, at the end of Risk: what each level of criticality may
 * lose under resource pressure and which operations hold it (from the code), and each safety or
 * privacy claim of the program with what holds it and how far it has come (from the canonical page).
 */
import type { AssuranceView } from './view.ts';

let { view }: { view: AssuranceView } = $props();
const copy = $derived(view.copy);
const criticality = $derived(view.criticality);
</script>

<section id="criticality" aria-labelledby="criticality-heading">
	<h2 id="criticality-heading">{copy.crHeading}</h2>
	<p>{copy.crLead}</p>

	<h3>{copy.crLevels}</h3>
	<ol class="levels">
		{#each criticality.levels as row (row.level)}
			<li data-level={row.level}>
				<strong>{copy[row.level]}</strong>
				<p><code lang="en">{row.operations.join(' · ')}</code></p>
				<dl lang="en">
					<dt>{copy.crUnder}</dt>
					<dd>{row.underPressure}</dd>
					<dt>{copy.crNever}</dt>
					<dd>{row.neverLoses}</dd>
				</dl>
			</li>
		{/each}
	</ol>

	<h3>{copy.crClaims}</h3>
	<p class="status-stack" aria-hidden="true">
		{#each criticality.statuses as entry (entry.status)}<span data-status={entry.status} style="--share: {entry.share}"></span>{/each}
	</p>
	<p class="muted">{criticality.summary}</p>
	<div class="claims">
		{#each criticality.claims as group (group.kind)}
			<section aria-label={copy[group.kind]}>
				<h4>{copy[group.kind]}</h4>
				<ul>
					{#each group.rows as row (row.claim)}
						<li>
							<span class="tag" data-status={row.status}>{copy[row.status]}</span>
							<span class="tag">{copy[row.criticality]}</span>
							<p lang="en">{row.claim}</p>
							<p class="muted" lang="en"><code>{row.heldBy}</code></p>
						</li>
					{/each}
				</ul>
			</section>
		{/each}
	</div>
	<p><a href={view.hrefs.pressure}>{copy.crMore}</a></p>
</section>
