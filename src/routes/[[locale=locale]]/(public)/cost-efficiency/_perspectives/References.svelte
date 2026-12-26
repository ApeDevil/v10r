<script lang="ts">
/**
 * Below the perspectives, on every one: the records the principle references and the canonical
 * guidance and measuring tools, so the detail is one step from any view.
 */
import { repositoryFileHref } from '#lib/docs/repository-links.ts';
import type { CedView } from './view.ts';

let {
	view,
	recordHref,
	docHref,
}: { view: CedView; recordHref: (id: string) => string; docHref: (path: string) => string } = $props();
const page = $derived(view.copy.page);
</script>

<section id="patterns" aria-labelledby="patterns-heading">
	<h2 id="patterns-heading">{view.titles.patterns}</h2>
	<p class="muted">{page.patternsIntro}</p>
	<ul class="records">
		{#each view.principle.references as record (record.id)}
			<li>
				<a href={recordHref(record.id)} lang="en">{record.title}</a>
				<span class="muted">{record.kind} · {page.patternsMaturity} {record.maturity}</span>
				<p lang="en">{record.why}</p>
			</li>
		{/each}
	</ul>
</section>

<section id="guidance" aria-labelledby="guidance-heading">
	<h2 id="guidance-heading">{view.titles.guidance}</h2>
	<div class="guidance">
		<div>
			<h3>{page.guidanceDocs}</h3>
			<ul class="docs">
				{#each view.principle.docs as doc (doc.path)}
					<li>
						<a href={doc.href ? docHref(doc.href) : repositoryFileHref(doc.path)}><code>{doc.path}</code></a>
						{#if doc.note}<span class="muted" lang="en">{doc.note}</span>{/if}
					</li>
				{/each}
			</ul>
		</div>
		<div>
			<h3>{page.guidanceMeasure}</h3>
			<p class="muted">{page.guidanceMeasureIntro}</p>
			<ul class="docs">
				{#each view.tools as tool (tool.path)}
					<li><code>{tool.path}</code> <span class="muted">{tool.describe}</span></li>
				{/each}
			</ul>
		</div>
	</div>
</section>
