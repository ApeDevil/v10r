<script lang="ts">
import ExplainerPanel from '#lib/components/3d/explainers/ExplainerPanel.svelte';
import { PageHeader } from '#lib/components/index.ts';
import { Badge } from '#lib/components/primitives/index.ts';
import { EXPLAINED, EXPLAINER_SHOWN, subjectToken } from '#lib/explainers/explainer-address.ts';
import type { EXPLAINER_MODES } from '#lib/explainers/technology-explainer.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import type { DepictionStatus } from '#lib/showcases/3d/product-browser/heat-pump-taxonomy.ts';
import { urlStateHref, writeUrlState } from '#lib/state/url-state.ts';
import { page } from '$app/state';

let { data } = $props();

const BASE = '/showcases/3d/product-browser';
const DEPICTION_LABEL: Record<DepictionStatus, () => string> = {
	settled: m.showcase_3d_product_browser_depiction_settled,
	provisional: m.showcase_3d_product_browser_depiction_provisional,
	unresolved: m.showcase_3d_product_browser_depiction_unresolved,
};

const explained = $derived(data.explained);
const specimen = $derived(data.specimens.find((candidate) => candidate.subject === explained?.explainer.subject));
/** This page showing `subject`, held still in one mode at one step. */
const viewHref = (subject: string, shown: { mode?: (typeof EXPLAINER_MODES)[number]; step?: string } = {}) =>
	urlStateHref(
		writeUrlState(page.url, EXPLAINER_SHOWN, {
			mode: shown.mode ?? 'revealed',
			step: shown.step ?? null,
			element: null,
			paused: shown.mode !== undefined,
		}),
		EXPLAINED,
		{ explain: subjectToken(subject) },
	);
const qualified = $derived(
	explained && explained.depiction !== 'settled'
		? {
				label: m.showcase_3d_product_browser_depiction_note({ status: DEPICTION_LABEL[explained.depiction]() }),
				severe: explained.depiction === 'unresolved',
			}
		: undefined,
);
const bytes = (count: number) => `${(count / 1024).toFixed(1)} KB`;
</script>

<div class="page">
	<PageHeader
		title={m.showcase_3d_product_browser_explain_lab_heading()}
		description={m.showcase_3d_product_browser_explain_lab_description()}
		breadcrumbs={[
			{ label: m.showcase_breadcrumb_home(), href: '/' },
			{ label: m.showcase_breadcrumb_showcases(), href: '/showcases' },
			{ label: m.showcase_3d_breadcrumb(), href: '/showcases/3d' },
			{ label: m.showcase_3d_product_browser_breadcrumb(), href: BASE },
			{ label: m.showcase_3d_product_browser_explain_lab_breadcrumb() },
		]}
	/>

	{#if explained && specimen}
		<section class="section" aria-labelledby="specimen-title" data-testid="explainer-specimen">
			<h2 id="specimen-title">{explained.explainer.title}</h2>
			<dl class="metrics">
				<div>
					<dt>{m.showcase_3d_product_browser_explain_lab_col_picture()}</dt>
					<dd>
						<code>{specimen.glyph}</code> ({specimen.level},
						{specimen.workings
							? m.showcase_3d_product_browser_explain_lab_workings()
							: m.showcase_3d_product_browser_explain_lab_own_glyph()})
					</dd>
				</div>
				<div>
					<dt>{m.showcase_3d_product_browser_metric_solids()}</dt>
					<dd data-metric="solids">{specimen.solids}</dd>
				</div>
				<div>
					<dt>{m.showcase_3d_product_browser_metric_triangles()}</dt>
					<dd data-metric="triangles">{specimen.triangles}</dd>
				</div>
				<div>
					<dt>{m.showcase_3d_product_browser_explain_lab_col_content()}</dt>
					<dd>{bytes(specimen.contentBytes)}</dd>
				</div>
				<div>
					<dt>{m.showcase_3d_product_browser_metric_definition()}</dt>
					<dd>{bytes(specimen.glyphBytes)}</dd>
				</div>
				<div>
					<dt>{m.showcase_3d_product_browser_metric_svg()}</dt>
					<dd>{bytes(specimen.svgBytes)}</dd>
				</div>
			</dl>

			<!-- A link is a navigation: what is on show is read from the address again. -->
			{#key page.url.search}
				<ExplainerPanel explainer={explained.explainer} glyphs={explained.glyphs} {qualified} rendering="auto" />
			{/key}

			{#if explained.explainer.picture.enclosure}
				<h3>{m.showcase_3d_product_browser_explain_lab_links()}</h3>
				<p class="note">{m.showcase_3d_product_browser_explain_lab_links_note()}</p>
				<ul class="views">
					{#each EXPLAINER_MODES as mode (mode)}
						{#each [undefined, ...specimen.steps] as step (step)}
							<li>
								<a href={viewHref(specimen.subject, { mode, ...(step ? { step } : {}) })} data-view-link={`${mode}/${step ?? ''}`}>
									{mode}{step ? ` · ${step}` : ''}
								</a>
							</li>
						{/each}
					{/each}
				</ul>
			{/if}
			<p class="note">
				<a href={localizeHref(`${BASE}/${specimen.subject}?explain=${subjectToken(specimen.subject)}`)}>
					{m.showcase_3d_product_browser_explain_lab_in_browser()}
				</a>
			</p>
		</section>
	{/if}

	<section class="section" aria-labelledby="sheet-title">
		<h2 id="sheet-title">{m.showcase_3d_product_browser_explain_lab_sheet()}</h2>
		<div class="scroll">
			<table data-testid="explainer-sheet">
				<thead>
					<tr>
						<th scope="col">{m.showcase_3d_product_browser_explain_lab_col_class()}</th>
						<th scope="col">{m.showcase_3d_product_browser_explain_lab_col_picture()}</th>
						<th scope="col">{m.showcase_3d_product_browser_explain_lab_col_elements()}</th>
						<th scope="col">{m.showcase_3d_product_browser_explain_lab_col_sequence()}</th>
						<th scope="col">{m.showcase_3d_product_browser_metric_triangles()}</th>
						<th scope="col">{m.showcase_3d_product_browser_explain_lab_col_content()}</th>
						<th scope="col">{m.showcase_3d_product_browser_explain_lab_col_problems()}</th>
					</tr>
				</thead>
				<tbody>
					{#each data.specimens as row (row.subject)}
						<tr data-subject={row.subject} aria-current={row.subject === specimen?.subject ? 'true' : undefined}>
							<th scope="row">
								<a href={viewHref(row.subject)}>{row.subject}</a>
								{#if row.depiction !== 'settled'}
									<Badge variant={row.depiction === 'unresolved' ? 'error' : 'warning'}>
										{DEPICTION_LABEL[row.depiction]()}
									</Badge>
								{/if}
							</th>
							<td><code>{row.glyph}</code></td>
							<td>{row.elements}</td>
							<td>{row.steps.length}</td>
							<td>{row.triangles}</td>
							<td>{bytes(row.contentBytes)}</td>
							<td data-problems={row.problems.length}>
								{row.problems.length === 0 ? m.showcase_3d_product_browser_explain_lab_none() : row.problems.join('; ')}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</section>
</div>

<style>
	.page {
		box-sizing: border-box;
		width: 100%;
		min-width: 0;
		max-width: var(--layout-max-width);
		margin: 0 auto;
		padding: var(--spacing-7) var(--spacing-4);
		display: flex;
		flex-direction: column;
		gap: var(--spacing-7);
	}

	.section {
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: var(--spacing-4);
	}

	h2 {
		font-size: var(--text-fluid-lg);
		font-weight: 600;
		color: var(--color-heading);
	}

	h3 {
		font-size: var(--text-fluid-base);
		font-weight: 600;
		color: var(--color-heading);
	}

	.metrics {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2) var(--spacing-6);
		margin: 0;
		font-size: var(--text-fluid-sm);
	}

	.metrics dt {
		color: var(--color-muted);
		font-size: var(--text-fluid-xs);
	}

	.metrics dd {
		margin: 0;
	}

	.note {
		color: var(--color-muted);
		font-size: var(--text-fluid-sm);
	}

	a {
		color: var(--color-primary);
	}

	.views {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-1) var(--spacing-4);
		font-size: var(--text-fluid-sm);
	}

	.scroll {
		overflow-x: auto;
	}

	table {
		width: 100%;
		border-collapse: collapse;
		font-size: var(--text-fluid-sm);
	}

	th,
	td {
		text-align: left;
		padding: var(--spacing-2) var(--spacing-3);
		border-bottom: 1px solid var(--color-border);
		vertical-align: top;
	}

	thead th {
		color: var(--color-muted);
		font-weight: 500;
	}

	tr[aria-current] {
		background: color-mix(in srgb, var(--color-primary) 6%, transparent);
	}
</style>
