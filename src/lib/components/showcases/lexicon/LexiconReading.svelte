<script lang="ts">
import Badge from '#lib/components/primitives/badge/Badge.svelte';
import type { LexiconCopy } from '#lib/showcases/lexicon/lexicon-showcase.ts';
import type { LexicalCandidate, LexicalResolution, LexicalSpan } from '#patterns/lexicon-resolver.ts';

interface Props {
	request: string;
	reading: LexicalResolution;
	copy: LexiconCopy;
	names: Record<string, string>;
}

let { request, reading, copy, names }: Props = $props();

const ORIGIN_COPY = {
	'synonyms-4.1': 'origin_synonyms',
	'le-1': 'origin_lexicon',
	'intent-trials': 'origin_lexicon',
	title: 'origin_title',
	capability: 'origin_capability',
	need: 'origin_need',
	technology: 'origin_technology',
	id: 'origin_id',
} as const;

const NEAR_KINDS = new Set(['narrower', 'broader', 'related', 'technology']);

const note = $derived(
	reading.status === 'refused'
		? reading.reason === 'too-many-tokens'
			? copy.note_refused_tokens
			: copy.note_refused_characters
		: copy[`note_${reading.status}`],
);

const spans = $derived('spans' in reading ? reading.spans : []);

const segments = $derived.by(() => {
	const parts: { text: string; span?: LexicalSpan }[] = [];
	let at = 0;
	for (const span of [...spans].sort((a, b) => a.start - b.start)) {
		if (span.start > at) parts.push({ text: request.slice(at, span.start) });
		parts.push({ text: request.slice(span.start, span.end), span });
		at = span.end;
	}
	if (at < request.length) parts.push({ text: request.slice(at) });
	return parts;
});

const nameOf = (target: LexicalCandidate['target']) => names[`${target.kind}:${target.id}`] ?? target.id;
const isNear = (candidate: LexicalCandidate) => NEAR_KINDS.has(candidate.kind);
</script>

<div class="reading">
	<p class="status">
		<Badge variant={reading.status === 'refused' ? 'error' : 'outline'}>{copy[`status_${reading.status}`]}</Badge>
		<span>{note}</span>
	</p>

	{#if spans.length > 0}
		<p class="request">
			{#each segments as segment}{#if segment.span}<mark
						class="phrase"
						class:near={segment.span.outcome === 'contextual'}
						class:negated={segment.span.negated}>{segment.text}</mark
					>{:else}{segment.text}{/if}{/each}
		</p>

		<ol class="links">
			{#each spans as span}
				<li class="link" class:negated={span.negated}>
					<div class="expression">
						<span class="written" lang={span.candidates[0]?.lang}>{span.written}</span>
						<Badge variant="outline">{copy[`outcome_${span.outcome}`]}</Badge>
						{#if span.negated}<Badge variant="error">{copy.negated}</Badge>{/if}
						{#if span.declaredAmbiguity}<Badge variant="outline">{copy.declared}</Badge>{/if}
					</div>
					<ul class="concepts">
						{#each span.candidates as candidate}
							<li class="concept" class:near={isNear(candidate)}>
								<span class="connector" aria-hidden="true"></span>
								<span class="relation">{copy[`kind_${candidate.kind}`]}</span>
								<span class="name">{nameOf(candidate.target)}</span>
								<Badge variant="secondary">{copy[`target_${candidate.target.kind}`]}</Badge>
							</li>
						{/each}
					</ul>
					{#if span.omittedCandidates > 0}
						<p class="omitted">{copy.omitted.replace('{count}', String(span.omittedCandidates))}</p>
					{/if}
					<details class="evidence">
						<summary>{copy.evidence}</summary>
						<dl>
							<dt>{copy.evidence_form}</dt>
							<dd><code>{span.form}</code></dd>
							<dt>{copy.evidence_steps}</dt>
							<dd>{span.steps.length > 0 ? span.steps.join(', ') : copy.evidence_steps_none}</dd>
							<dt>{copy.evidence_position}</dt>
							<dd>{span.start}–{span.end}</dd>
						</dl>
						<table>
							<thead>
								<tr>
									<th scope="col">{copy.evidence_label}</th>
									<th scope="col">{copy.evidence_source}</th>
									<th scope="col">{copy.evidence_support}</th>
								</tr>
							</thead>
							<tbody>
								{#each span.candidates as candidate}
									<tr>
										<td>
											<span lang={candidate.lang}>{candidate.label}</span>
											· {copy[`lang_${candidate.lang}`]}
											{#if candidate.refers}· {copy.evidence_refers} {nameOf(candidate.refers)}{/if}
										</td>
										<td>{copy[ORIGIN_COPY[candidate.origin]]}</td>
										<td>{candidate.contextSupport}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</details>
				</li>
			{/each}
		</ol>
	{/if}

	{#if 'contexts' in reading && reading.contexts.length > 0}
		<p class="contexts">{copy.request_context}: {reading.contexts.join(', ')}</p>
	{/if}
</div>

<style>
	.reading {
		display: grid;
		gap: var(--spacing-4);
	}

	.status {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--spacing-2);
	}

	.request {
		font-size: var(--text-fluid-lg);
		overflow-wrap: anywhere;
	}

	.phrase {
		background: var(--color-primary-container);
		color: var(--color-on-primary-container);
		border-radius: var(--radius-sm);
		padding-inline: 0.15em;
	}

	.phrase.near {
		background: transparent;
		color: inherit;
		text-decoration: underline dashed var(--color-primary);
		text-underline-offset: 0.2em;
	}

	.phrase.negated,
	.link.negated .written {
		text-decoration: line-through;
	}

	.links {
		display: grid;
		gap: var(--spacing-4);
		list-style: none;
		padding: 0;
		margin: 0;
	}

	.link {
		display: grid;
		gap: var(--spacing-2);
		padding: var(--spacing-3);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-md);
	}

	.expression {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--spacing-2);
	}

	.written {
		font-weight: 600;
		overflow-wrap: anywhere;
	}

	.concepts {
		display: grid;
		gap: var(--spacing-1);
		list-style: none;
		margin: 0;
		padding-inline-start: var(--spacing-4);
	}

	.concept {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--spacing-2);
	}

	.connector {
		inline-size: 2.5rem;
		border-block-start: 2px solid var(--color-primary);
	}

	.concept.near .connector {
		border-block-start-style: dashed;
		border-color: var(--color-muted);
	}

	.link.negated .connector {
		border-color: var(--color-error);
	}

	.relation,
	.omitted,
	.contexts,
	.evidence {
		color: var(--color-muted);
		font-size: var(--text-fluid-sm);
	}

	.name {
		font-weight: 600;
	}

	.evidence dl {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: var(--spacing-1) var(--spacing-3);
		margin-block: var(--spacing-2);
	}

	.evidence dd {
		margin: 0;
	}

	.evidence table {
		display: block;
		overflow-x: auto;
		border-collapse: collapse;
	}

	.evidence th,
	.evidence td {
		text-align: start;
		padding: var(--spacing-1) var(--spacing-2);
		border-block-start: 1px solid var(--color-border);
		vertical-align: top;
	}
</style>
