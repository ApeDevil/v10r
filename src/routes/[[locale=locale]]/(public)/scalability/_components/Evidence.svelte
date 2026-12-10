<script lang="ts">
/**
 * Where each kind of number on the page comes from: the evidence kinds, the measured reference's
 * own notes, the provider allowances as #84 read them, and what the model cannot say. Drawn in the
 * build: none of it changes with the laboratory's setting.
 */
import { figure } from '../figures.ts';
import type { ScaleCopy, ScaleEvidence } from '../page-copy.ts';

let {
	evidence,
	further,
	links,
	copy,
	locale,
	navCed,
	navStudio,
}: {
	evidence: ScaleEvidence;
	further: { title: string; href: string }[];
	links: { ced: string; studio: string };
	copy: ScaleCopy;
	locale: string;
	navCed: string;
	navStudio: string;
} = $props();
</script>

<section id="evidence" aria-labelledby="evidence-heading">
	<h2 id="evidence-heading">{copy.evidenceHeading}</h2>
	<p>{copy.evidenceLead}</p>

	<h3>{copy.evidenceKindsHeading}</h3>
	<ul class="figures">
		{#each Object.entries(copy.kinds) as [kind, label] (kind)}
			<li><span class="tag" data-kind={kind}>{label}</span> {copy.kindTexts[kind as keyof typeof copy.kindTexts]}</li>
		{/each}
	</ul>

	<h3>{copy.evidenceReferenceHeading}</h3>
	<ul class="figures" lang="en">
		<li><span class="tag" data-kind={evidence.reference.workKind}>{copy.kinds[evidence.reference.workKind]}</span> {evidence.reference.work}</li>
		<li><span class="tag" data-kind={evidence.reference.standingKind}>{copy.kinds[evidence.reference.standingKind]}</span> {evidence.reference.standing}</li>
		{#each evidence.reference.assumptions as assumption (assumption)}<li>{assumption}</li>{/each}
	</ul>

	<h3>{copy.evidenceAllowancesHeading}</h3>
	<div class="scroll">
		<table>
			<thead>
				<tr><th scope="col">{copy.limit}</th><th scope="col">{copy.amount}</th><th scope="col">{copy.kinds.documented} / {copy.kinds.observed}</th><th scope="col">{copy.evidenceChecked}</th></tr>
			</thead>
			<tbody>
				{#each evidence.allowances as allowance (allowance.id)}
					<tr>
						<th scope="row" lang="en">{#if allowance.source.startsWith('https://')}<a href={allowance.source} rel="external noopener">{allowance.resource}</a>{:else}{allowance.resource}{/if}</th>
						<td>{figure(allowance.amount, locale)} <span lang="en">{allowance.unit}</span></td>
						<td><span class="tag" data-kind={allowance.kind}>{copy.kinds[allowance.kind]}</span></td>
						<td>{allowance.checked}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>

	<h3>{copy.limitsHeading}</h3>
	<ul class="figures" lang="en">
		{#each evidence.limits as limit (limit)}<li>{limit}</li>{/each}
	</ul>
	<p class="muted">{copy.revision}: {evidence.revision}</p>
</section>

{#if further.length > 0}
	<section class="further" aria-labelledby="further-heading">
		<h2 id="further-heading">{copy.furtherHeading}</h2>
		<ul>
			{#each further as doc (doc.href)}
				<li><a href={doc.href}>{doc.title}</a></li>
			{/each}
			<li><a href={links.ced}>{navCed}</a></li>
			<li><a href={links.studio}>{navStudio}</a></li>
		</ul>
	</section>
{/if}
