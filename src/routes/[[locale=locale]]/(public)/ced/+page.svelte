<script lang="ts">
/**
 * Cost-Efficient Design: the public face of the `cost-efficient-design` principle, beside the
 * Ontology Atlas. The discipline (credo, model, growth classes, seven questions) is read from its
 * canonical page and the patterns from the registry record, both at build time; this page writes
 * neither a second time. Its sections are `CED_SECTIONS`, the list the navigation reads too.
 *
 * The canonical text is English; it carries `lang="en"` inside a page whose chrome is localized.
 */

import { CED_SECTIONS, type CedSectionId } from '#lib/ced/sections.ts';
import { BackLink, PageHeader } from '#lib/components/composites/index.ts';
import { PageContainer } from '#lib/components/layout/index.ts';
import { Badge, Body, Cell, Header, HeaderCell, Row, Table } from '#lib/components/primitives/index.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import { anatomyHref } from '#lib/ontology/atlas-address.ts';
import * as m from '#lib/paraglide/messages.js';

let { data } = $props();
const discipline = $derived(data.discipline);
const principle = $derived(data.principle);
const safetyDoc = $derived(principle.docs.find((doc) => doc.path.endsWith('cost-safety.md')));
const disciplineDoc = $derived(principle.docs.find((doc) => doc.path.endsWith('cost-efficient-design.md')));

const title = (id: CedSectionId): string => CED_SECTIONS.find((section) => section.id === id)?.title() ?? id;

/** Scripts that measure the built deployment locally; each is described in the canonical page. */
const TOOLS = [
	{ path: 'scripts/perf/serve-build-output.ts', describe: m.ced_tool_serve },
	{ path: 'scripts/perf/crawl-cost.ts', describe: m.ced_tool_crawl },
	{ path: 'scripts/cost/workload-cost.ts', describe: m.ced_tool_workload },
];
</script>

<PageContainer width="wide" class="pt-7">
	<PageHeader
		title={m.ced_title()}
		description={m.ced_description()}
		breadcrumbs={[{ label: m.nav_home(), href: '/' }, { label: m.ced_title() }]}
	/>

	<blockquote class="credo" lang="en">
		<span class="label">{m.ced_credo_label()}</span>
		{discipline.credo}
	</blockquote>

	<nav class="contents" aria-label={m.ced_contents_aria()}>
		<ol>
			{#each CED_SECTIONS as section (section.id)}
				<li><a href="#{section.id}">{section.title()}</a></li>
			{/each}
		</ol>
	</nav>

	<section id="purpose" aria-labelledby="purpose-heading">
		<h2 id="purpose-heading">{title('purpose')}</h2>
		<p>{m.ced_purpose_atlas()}</p>
		<p>{m.ced_purpose_one_ontology()}</p>
		<p>{m.ced_purpose_always_on()}</p>
		<p><a href={localizeHref(anatomyHref(principle.id))}>{m.ced_open_principle()}</a></p>
	</section>

	<section id="discipline" aria-labelledby="discipline-heading">
		<h2 id="discipline-heading">{title('discipline')}</h2>
		<p>{m.ced_discipline_intro()}</p>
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
		<p>{m.ced_complexity_intro()}</p>
		<Table>
			<Header>
				<Row>
					<HeaderCell>{m.ced_complexity_growth()}</HeaderCell>
					<HeaderCell>{m.ced_complexity_meaning()}</HeaderCell>
					<HeaderCell>{m.ced_complexity_example()}</HeaderCell>
				</Row>
			</Header>
			<Body>
				{#each discipline.growth as row (row.growth)}
					<Row>
						<Cell>
							<span lang="en">{row.growth}</span>
							{#if row.defect}<Badge variant="warning">{m.ced_complexity_defect()}</Badge>{/if}
						</Cell>
						<Cell><span lang="en">{row.meaning}</span></Cell>
						<Cell><span lang="en">{row.example}</span></Cell>
					</Row>
				{/each}
			</Body>
		</Table>
		<p class="note">{m.ced_complexity_note()}</p>
	</section>

	<section id="lab" aria-labelledby="lab-heading">
		<h2 id="lab-heading">{title('lab')}</h2>
		<!-- Loaded in the browser only: the lab's code and sliders stay out of the file and of the
		     route table every page downloads. Without script, the engine runs on the command line. -->
		{#await import('./_components/CostLab.svelte')}
			<p class="note"><code>scripts/cost/workload-cost.ts</code> {m.ced_tool_workload()}</p>
		{:then { default: CostLab }}
			<CostLab locale={data.locale} prices={data.prices} records={data.labRecords} contractsHref={disciplineDoc?.href ?? null} />
		{/await}
	</section>

	<section id="safety" aria-labelledby="safety-heading">
		<h2 id="safety-heading">{title('safety')}</h2>
		<p>{m.ced_safety_body()}</p>
		<p>{m.ced_safety_no_guarantee()}</p>
		{#if safetyDoc?.href}
			<p><a href={localizeHref(safetyDoc.href)}>{m.ced_safety_link()}</a></p>
		{/if}
	</section>

	<section id="patterns" aria-labelledby="patterns-heading">
		<h2 id="patterns-heading">{title('patterns')}</h2>
		<p>{m.ced_patterns_intro()}</p>
		<ul class="records">
			{#each principle.references as record (record.id)}
				<li>
					<a href={localizeHref(anatomyHref(record.id))} lang="en">{record.title}</a>
					<span class="meta">{record.kind} · {m.ced_patterns_maturity()} {record.maturity}</span>
					<p lang="en">{record.why}</p>
				</li>
			{/each}
		</ul>
	</section>

	<section id="guidance" aria-labelledby="guidance-heading">
		<h2 id="guidance-heading">{title('guidance')}</h2>
		<h3>{m.ced_guidance_docs()}</h3>
		<ul class="docs">
			{#each principle.docs as doc (doc.path)}
				<li>
					{#if doc.href}<a href={localizeHref(doc.href)}><code>{doc.path}</code></a>{:else}<code>{doc.path}</code>{/if}
					{#if doc.note}<span class="meta" lang="en">{doc.note}</span>{/if}
				</li>
			{/each}
		</ul>
		<h3>{m.ced_guidance_measure()}</h3>
		<p>{m.ced_guidance_measure_intro()}</p>
		<ul class="docs">
			{#each TOOLS as tool (tool.path)}
				<li><code>{tool.path}</code> <span class="meta">{tool.describe()}</span></li>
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
	#lab {
		max-width: 100%;
	}

	#complexity > p {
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
</style>
