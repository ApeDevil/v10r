<script lang="ts">
/**
 * MCP 3D showcase — the pattern end to end, on the same modeling core every surface runs: the
 * example models are exactly what an agent sends `generate_model`, the viewer evaluates them with
 * the server's engine (in a Web Worker), a patch is applied by the same `applyModelPatch`, and the
 * share link is the same `m1.` fragment the MCP answer carries. Nothing here bypasses the domain.
 */
import { applyModelPatch, tryEncodeModelLink } from '#lib/asset-production/modeling/index.ts';
import { ModelViewer } from '#lib/components/3d/index.ts';
import { Alert, BackLink, Card, PageHeader, ShowcaseDocs } from '#lib/components/composites/index.ts';
import { Button, ToggleGroup } from '#lib/components/primitives/index.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import type { ModelPatch, ParametricModel } from '#lib/schemas/parametric-model.ts';
import { EXAMPLE_MODELS, type ExampleModelId, exampleModel } from '#lib/showcases/3d/mcp/example-models.ts';

let { data } = $props();

/** The page's words, resolved in the build for this locale (`mcp-copy.ts`). */
const copy = $derived(data.mcp3d);

const CATEGORIES: { id: string; example: ExampleModelId; title: () => string; body: () => string }[] = [
	{ id: 'A', example: 'primitives', title: () => copy.catATitle, body: () => copy.catABody },
	{ id: 'B', example: 'bracket', title: () => copy.catBTitle, body: () => copy.catBBody },
	{ id: 'C', example: 'organic', title: () => copy.catCTitle, body: () => copy.catCBody },
	{ id: 'D', example: 'enclosure', title: () => copy.catDTitle, body: () => copy.catDBody },
	{ id: 'R', example: 'perforated', title: () => copy.catRTitle, body: () => copy.catRBody },
	{ id: 'X', example: 'lamp', title: () => copy.catXTitle, body: () => copy.catXBody },
];

/** Category E: the patch an agent sends `modify_model`, applied by the same function the server uses. */
const PATCH: ModelPatch = { parameters: { height: 60, wall: 2 }, operations: { holes: { count: 6 } } };

let selected = $state<ExampleModelId>('enclosure');
let model = $state.raw<ParametricModel>(exampleModel('enclosure').model);
let patched = $state(false);

const category = $derived(CATEGORIES.find((c) => c.example === selected) ?? CATEGORIES[3]);
const definition = $derived(JSON.stringify(model));
const payload = $derived(tryEncodeModelLink(model));
const viewerHref = $derived(payload ? `${localizeHref('/3d/view')}#${payload}` : null);
const endpoint = $derived(typeof location === 'undefined' ? '/api/mcp/3d' : `${location.origin}/api/mcp/3d`);

function pick(id: string) {
	if (!EXAMPLE_MODELS.some((example) => example.id === id)) return;
	selected = id as ExampleModelId;
	model = exampleModel(selected).model;
	patched = false;
}

function applyPatch() {
	const next = applyModelPatch(exampleModel('enclosure').model, PATCH);
	if (!next.ok) return;
	selected = 'enclosure';
	model = next.value as ParametricModel;
	patched = true;
}
</script>

<div class="page">
	<PageHeader
		title={copy.title}
		description={copy.description}
		breadcrumbs={[
			{ label: m.showcase_breadcrumb_home(), href: '/' },
			{ label: m.showcase_breadcrumb_showcases(), href: '/showcases' },
			{ label: m.showcase_3d_breadcrumb(), href: '/showcases/3d' },
			{ label: copy.breadcrumb },
		]}
	>
		<ShowcaseDocs />
	</PageHeader>

	<Alert variant="info" title={copy.scopeTitle} description={copy.scopeBody} />

	<section class="pick" aria-labelledby="mcp3d-categories">
		<h2 id="mcp3d-categories" class="heading">{copy.categoriesHeading}</h2>
		<ToggleGroup
			bind:value={() => selected, pick}
			size="sm"
			items={CATEGORIES.map((c) => ({ value: c.example, label: `${c.id} · ${c.title()}` }))}
		/>
		<p class="lead">{patched ? copy.catEBody : category.body()}</p>
	</section>

	<ModelViewer {model} link={viewerHref ? `${typeof location === 'undefined' ? '' : location.origin}${viewerHref}` : null} onchange={(next) => (model = next)} />

	<div class="panels">
		<Card>
			{#snippet header()}
				<h2 class="heading">E · {copy.catETitle}</h2>
			{/snippet}
			<p>{copy.catEIntro}</p>
			<pre class="code"><code>{JSON.stringify({ tool: 'modify_model', arguments: { model: '…the enclosure…', patch: PATCH } }, null, 2)}</code></pre>
			<div class="actions">
				<Button variant="primary" size="sm" onclick={applyPatch}>{copy.catEApply}</Button>
				{#if patched}
					<Button variant="outline" size="sm" onclick={() => pick('enclosure')}>{copy.catEReset}</Button>
				{/if}
			</div>
		</Card>

		<Card>
			{#snippet header()}
				<h2 class="heading">F · {copy.catFTitle}</h2>
			{/snippet}
			<p>{copy.catFBody}</p>
			<p class="muted">
				{copy.catFSizes.replace('{definition}', String(definition.length)).replace('{link}', String(payload?.length ?? 0))}
			</p>
			{#if viewerHref}
				<div class="actions">
					<Button variant="outline" size="sm" href={viewerHref} target="_blank" rel="noopener">{copy.catFOpen}</Button>
				</div>
			{/if}
		</Card>

		<Card>
			{#snippet header()}
				<h2 class="heading">G · {copy.catGTitle}</h2>
			{/snippet}
			<p>{copy.catGBody}</p>
			<pre class="code"><code>{`claude mcp add --transport http v10r-3d ${endpoint}`}</code></pre>
			<p class="muted">{copy.catGTools}</p>
			<p class="muted">{copy.catGHosts}</p>
		</Card>

		<Card>
			{#snippet header()}
				<h2 class="heading">H · {copy.catHTitle}</h2>
			{/snippet}
			<p>{copy.catHBody}</p>
		</Card>
	</div>

	<section class="connect" aria-labelledby="mcp3d-connect">
		<h2 id="mcp3d-connect" class="heading">{copy.connectHeading}</h2>
		<p>{copy.connectIntro}</p>
		<pre class="code"><code>{endpoint}</code></pre>
		<div class="panels">
			<Card>
				{#snippet header()}
					<h3 class="heading">ChatGPT</h3>
				{/snippet}
				<ol class="steps">
					<li>{copy.connectChatgptStep1}</li>
					<li>{copy.connectChatgptStep2}</li>
					<li>{copy.connectChatgptStep3}</li>
					<li>{copy.connectChatgptStep4}</li>
				</ol>
				<p class="muted">{copy.connectChatgptStatus}</p>
			</Card>
			<Card>
				{#snippet header()}
					<h3 class="heading">Claude</h3>
				{/snippet}
				<ol class="steps">
					<li>{copy.connectClaudeStep1}</li>
					<li>{copy.connectClaudeStep2}</li>
				</ol>
				<p class="muted">{copy.connectClaudeStatus}</p>
			</Card>
			<Card>
				{#snippet header()}
					<h3 class="heading">Claude Code</h3>
				{/snippet}
				<pre class="code"><code>{`claude mcp add --transport http v10r-3d ${endpoint}`}</code></pre>
				<p>{copy.connectCodeStep}</p>
				<p class="muted">{copy.connectClaudeStatus}</p>
			</Card>
		</div>
		<p><a class="link" href={localizeHref('/account/connections')}>{copy.connectRevoke} →</a></p>
	</section>

	<details class="definition">
		<summary>{copy.definitionHeading.replace('{bytes}', String(definition.length))}</summary>
		<pre class="code"><code>{JSON.stringify(model, null, 2)}</code></pre>
	</details>

	<BackLink href="/showcases/3d" label={m.showcase_3d_breadcrumb()} />
</div>

<style>
	.page {
		max-width: var(--layout-max-width);
		margin: 0 auto;
		padding: var(--spacing-7) var(--spacing-4);
		display: flex;
		flex-direction: column;
		gap: var(--spacing-4);
	}

	.pick {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-2);
	}

	.heading {
		font-size: var(--text-fluid-base);
		font-weight: 600;
		margin: 0;
	}

	.lead {
		color: var(--color-muted);
		margin: 0;
	}

	.panels {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(20rem, 1fr));
		gap: var(--spacing-4);
	}

	.muted {
		color: var(--color-muted);
		font-size: var(--text-fluid-sm);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2);
		margin-block-start: var(--spacing-2);
	}

	.code {
		font-family: var(--font-mono);
		font-size: var(--text-fluid-xs, 0.8rem);
		background: var(--color-subtle);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-md);
		padding: var(--spacing-2) var(--spacing-3);
		overflow-x: auto;
		white-space: pre;
		margin: var(--spacing-2) 0 0;
	}

	.connect {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-3);
	}

	.connect p {
		margin: 0;
	}

	.steps {
		margin: 0;
		padding-inline-start: var(--spacing-5);
		display: flex;
		flex-direction: column;
		gap: var(--spacing-2);
	}

	.link {
		color: var(--color-primary);
	}

	.definition summary {
		cursor: pointer;
		font-weight: 600;
	}
</style>
