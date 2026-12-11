<script lang="ts">
import { Badge } from '#lib/components/index.ts';
import { evidenceHref } from '#lib/docs/repository-links.ts';
import { type Locale, localizeHref } from '#lib/i18n/index.ts';
import { EVIDENCE_KIND_LABELS, EVIDENCE_LABS } from '#patterns/architecture-engineering/index.ts';
import type { LabsCopy } from '../overview-copy.ts';
import PatternLinks from './PatternLinks.svelte';

let { copy, locale }: { copy: LabsCopy; locale: Locale } = $props();
</script>

<h2 id="labs-title">{copy.title}</h2>
<p class="section-lead">{copy.lead}</p>
<div class="labs">
	{#each EVIDENCE_LABS as lab}
		<article class="lab" id={`lab-${lab.id}`}>
			<div class="lab-head">
				<h3 lang="en">{lab.title}</h3>
				{#if lab.status === 'missing'}
					<Badge variant="warning">{copy.missing}</Badge>
				{:else}
					<Badge variant={lab.kind === 'measured' ? 'success' : 'default'}><span lang="en">{EVIDENCE_KIND_LABELS[lab.kind]}</span></Badge>
				{/if}
			</div>
			<p lang="en">{lab.question}</p>
			<p class="list-title">{copy.accountsFor}</p>
			<ul lang="en">{#each lab.accounts_for as item}<li>{item}</li>{/each}</ul>
			<p class="limitations"><strong>{copy.limitations}</strong> <span lang="en">{lab.limitations}</span></p>
			<ul class="lab-links" lang="en">
				{#each lab.refs as entry}
					{@const link = evidenceHref(entry.ref)}
					<li>
						<a
							href={link.external ? link.href : localizeHref(link.href, { locale })}
							target={link.external ? '_blank' : undefined}
							rel={link.external ? 'noopener noreferrer' : undefined}>{entry.label}</a
						>
					</li>
				{/each}
			</ul>
			<PatternLinks ids={lab.patterns} {locale} />
		</article>
	{/each}
</div>
