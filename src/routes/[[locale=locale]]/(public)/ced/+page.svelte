<script lang="ts">
/**
 * Cost-Efficient Design: the public face of the `cost-efficient-design` principle, beside the
 * Ontology Atlas. The discipline (credo, model, growth classes, seven questions) is read from its
 * canonical page and the patterns from the registry record, both at build time; this page writes
 * neither a second time. Its sections are `CED_SECTIONS`, the list the navigation reads too.
 *
 * The canonical text is English; it carries `lang="en"` inside a page whose chrome is localized.
 */

import type { CedSectionId } from '#lib/ced/sections.ts';
import { BackLink, PageHeader } from '#lib/components/composites/index.ts';
import { PageContainer } from '#lib/components/layout/index.ts';
import { Badge, Body, Cell, Header, HeaderCell, Row, Table } from '#lib/components/primitives/index.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import { anatomyHref } from '#lib/ontology/atlas-address.ts';
import * as m from '#lib/paraglide/messages.js';

let { data } = $props();
/** The page's words, resolved in the build for this locale (`page-copy.ts`), not carried in its script. */
const copy = $derived(data.copy.page);
const discipline = $derived(data.discipline);
const principle = $derived(data.principle);
const safetyDoc = $derived(principle.docs.find((doc) => doc.path.endsWith('cost-safety.md')));
const disciplineDoc = $derived(principle.docs.find((doc) => doc.path.endsWith('cost-efficient-design.md')));

const title = (id: CedSectionId): string => data.sections.find((section) => section.id === id)?.title ?? id;

/** Scripts that measure the built deployment locally; each is described in the canonical page. */
const tools = $derived([
	{ path: 'scripts/perf/serve-build-output.ts', describe: copy.toolServe },
	{ path: 'scripts/perf/crawl-cost.ts', describe: copy.toolCrawl },
	{ path: 'scripts/cost/workload-cost.ts', describe: copy.toolWorkload },
]);

/** The page's lazily loaded parts share one chunk; without script, the static text stays. */
const parts = () => import('./_components/interactive.ts');
</script>

<PageContainer width="wide" class="pt-7">
	<PageHeader
		title={copy.title}
		description={copy.description}
		breadcrumbs={[{ label: m.nav_home(), href: '/' }, { label: copy.title }]}
	/>

	<blockquote class="credo" lang="en">
		<span class="label">{copy.credoLabel}</span>
		{discipline.credo}
	</blockquote>

	<nav class="contents" aria-label={copy.contentsAria}>
		<ol>
			{#each data.sections as section (section.id)}
				<li><a href="#{section.id}">{section.title}</a></li>
			{/each}
		</ol>
	</nav>

	<section id="purpose" aria-labelledby="purpose-heading">
		<h2 id="purpose-heading">{title('purpose')}</h2>
		<p>{copy.purposeAtlas}</p>
		<p>{copy.purposeOneOntology}</p>
		<p>{copy.purposeAlwaysOn}</p>
		<p><a href={localizeHref(anatomyHref(principle.id))}>{copy.openPrinciple}</a></p>
	</section>

	<section id="discipline" aria-labelledby="discipline-heading">
		<h2 id="discipline-heading">{title('discipline')}</h2>
		<p>{copy.disciplineIntro}</p>
		<div class="steps" lang="en">
			{#each discipline.steps as step (step.step)}
				<div class="step">
					<h3>{step.step}</h3>
					<ol>
						{#each step.questions as question (question.position)}
							<li value={question.position}>
								<strong>{question.name}.</strong>
								{question.question}
								<span class="answer">{question.answer}</span>
							</li>
						{/each}
					</ol>
				</div>
			{/each}
		</div>
	</section>

	<section id="complexity" aria-labelledby="complexity-heading">
		<h2 id="complexity-heading">{title('complexity')}</h2>
		<p class="model" lang="en"><code>{discipline.model}</code></p>
		<p>{copy.complexityIntro}</p>
		<Table>
			<Header>
				<Row>
					<HeaderCell>{copy.complexityGrowth}</HeaderCell>
					<HeaderCell>{copy.complexityMeaning}</HeaderCell>
					<HeaderCell>{copy.complexityExample}</HeaderCell>
				</Row>
			</Header>
			<Body>
				{#each discipline.growth as row (row.growth)}
					<Row>
						<Cell>
							<span lang="en">{row.growth}</span>
							{#if row.defect}<Badge variant="warning">{copy.complexityDefect}</Badge>{/if}
						</Cell>
						<Cell><span lang="en">{row.meaning}</span></Cell>
						<Cell><span lang="en">{row.example}</span></Cell>
					</Row>
				{/each}
			</Body>
		</Table>
		<p class="note">{copy.complexityNote}</p>
	</section>

	<section id="lab" aria-labelledby="lab-heading">
		<h2 id="lab-heading">{title('lab')}</h2>
		<!-- Loaded in the browser only: the lab's code and sliders stay out of the file and of the
		     route table every page downloads. Without script, the engine runs on the command line. -->
		{#await parts()}
			<p class="note"><code>scripts/cost/workload-cost.ts</code> {copy.toolWorkload}</p>
		{:then { CostLab }}
			<CostLab
				locale={data.locale}
				copy={data.copy.lab}
				prices={data.prices}
				records={data.labRecords}
				contractsHref={disciplineDoc?.href ?? null}
			/>
		{/await}
	</section>

	<section id="amplification" aria-labelledby="amplification-heading">
		<h2 id="amplification-heading">{title('amplification')}</h2>
		<p>{data.copy.amplification.intro}</p>
		{#await parts() then { AmplificationExamples }}
			<AmplificationExamples
				locale={data.locale}
				copy={data.copy}
				prices={data.prices}
				examples={data.amplification}
				growth={discipline.growth}
				instanceLimit={data.instanceLimit}
			/>
		{/await}
	</section>

	<section id="limits" aria-labelledby="limits-heading">
		<h2 id="limits-heading">{title('limits')}</h2>
		<p>{data.copy.limits.intro}</p>
		<div class="scroll">
			<Table>
				<Header>
					<Row>
						<HeaderCell>{data.copy.limits.limit}</HeaderCell>
						<HeaderCell>{data.copy.limits.value}</HeaderCell>
						<HeaderCell>{data.copy.limits.counted}</HeaderCell>
						<HeaderCell>{data.copy.limits.where}</HeaderCell>
					</Row>
				</Header>
				<Body>
					{#each data.limits as limit (limit.where)}
						<Row>
							<Cell>{limit.name}</Cell>
							<Cell class="num">{limit.value}</Cell>
							<Cell>{limit.counted}</Cell>
							<Cell><code>{limit.where}</code></Cell>
						</Row>
					{/each}
				</Body>
			</Table>
		</div>
		<p>{data.copy.limits.degrade}</p>
		<p>{data.copy.limits.cap}</p>
	</section>

	<section id="safety" aria-labelledby="safety-heading">
		<h2 id="safety-heading">{title('safety')}</h2>
		<p>{copy.safetyBody}</p>
		<p>{copy.safetyNoGuarantee}</p>
		{#if safetyDoc?.href}
			<p><a href={localizeHref(safetyDoc.href)}>{copy.safetyLink}</a></p>
		{/if}
	</section>

	<section id="patterns" aria-labelledby="patterns-heading">
		<h2 id="patterns-heading">{title('patterns')}</h2>
		<p>{copy.patternsIntro}</p>
		<ul class="records">
			{#each principle.references as record (record.id)}
				<li>
					<a href={localizeHref(anatomyHref(record.id))} lang="en">{record.title}</a>
					<span class="meta">{record.kind} · {copy.patternsMaturity} {record.maturity}</span>
					<p lang="en">{record.why}</p>
				</li>
			{/each}
		</ul>
	</section>

	<section id="guidance" aria-labelledby="guidance-heading">
		<h2 id="guidance-heading">{title('guidance')}</h2>
		<h3>{copy.guidanceDocs}</h3>
		<ul class="docs">
			{#each principle.docs as doc (doc.path)}
				<li>
					{#if doc.href}<a href={localizeHref(doc.href)}><code>{doc.path}</code></a>{:else}<code>{doc.path}</code>{/if}
					{#if doc.note}<span class="meta" lang="en">{doc.note}</span>{/if}
				</li>
			{/each}
		</ul>
		<h3>{copy.guidanceMeasure}</h3>
		<p>{copy.guidanceMeasureIntro}</p>
		<ul class="docs">
			{#each tools as tool (tool.path)}
				<li><code>{tool.path}</code> <span class="meta">{tool.describe}</span></li>
			{/each}
		</ul>
	</section>

	<BackLink href="/" label={m.nav_home()} />
</PageContainer>

<style>
	section {
		max-width: 72ch;
		padding-block: var(--spacing-5);
		scroll-margin-top: var(--spacing-7);
	}

	#complexity,
	#lab,
	#amplification,
	#limits {
		max-width: 100%;
	}

	#complexity > p,
	#amplification > p,
	#limits > p {
		max-width: 72ch;
	}

	h2 {
		margin: 0 0 var(--spacing-3);
	}

	h3 {
		font-size: var(--text-sm);
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--color-muted);
		margin: var(--spacing-4) 0 var(--spacing-2);
	}

	p {
		margin: 0 0 var(--spacing-3);
	}

	.credo {
		max-width: 72ch;
		margin: var(--spacing-4) 0;
		padding: var(--spacing-3) var(--spacing-4);
		border-left: 3px solid var(--color-primary);
		font-size: var(--text-lg);
		font-weight: 600;
		color: var(--color-heading);
	}

	.label {
		display: block;
		font-size: var(--text-xs);
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--color-muted);
	}

	.contents ol {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2) var(--spacing-5);
		margin: 0;
		padding: 0;
		list-style: none;
		font-size: var(--text-sm);
	}

	.steps {
		display: grid;
		gap: var(--spacing-4);
	}

	.step ol {
		margin: 0;
		padding-left: var(--spacing-5);
		display: grid;
		gap: var(--spacing-2);
	}

	.answer {
		display: block;
		color: var(--color-muted);
		font-size: var(--text-sm);
	}

	.model code {
		font-size: var(--text-sm);
		overflow-wrap: anywhere;
	}

	.note,
	.meta {
		color: var(--color-muted);
		font-size: var(--text-sm);
	}

	.records,
	.docs {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--spacing-3);
	}

	.records p {
		margin: var(--spacing-1) 0 0;
		font-size: var(--text-sm);
	}

	.records .meta,
	.docs .meta {
		margin-left: var(--spacing-2);
	}

	code {
		overflow-wrap: anywhere;
	}

	.scroll {
		overflow-x: auto;
	}

	.scroll :global(.num) {
		text-align: right;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
</style>
