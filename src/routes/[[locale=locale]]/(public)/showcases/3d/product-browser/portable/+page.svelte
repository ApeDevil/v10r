<script lang="ts">
import { detectModelContext } from '#lib/client-actions/model-context.ts';
import { Alert } from '#lib/components/composites/index.ts';
import { CodeBlock } from '#lib/components/composites/info-dialog/index.ts';
import { PageHeader, ShowcaseDocs } from '#lib/components/index.ts';
import { Button, Select } from '#lib/components/primitives/index.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';

let { data } = $props();

const ENTRY = '__entry__';
// svelte-ignore state_referenced_locally
let chosen = $state(data.classId === '' ? ENTRY : data.classId);
const options = $derived([{ value: ENTRY, label: m.showcase_3d_portable_handoff_entry() }, ...data.classes]);

/** Unknown until the browser says; without JavaScript the page says nothing about it. */
let webMcp = $state<boolean>();
$effect(() => {
	webMcp = detectModelContext() !== null;
});

const EXPOSURES = [
	{ title: m.showcase_3d_portable_exposure_site, what: m.showcase_3d_portable_exposure_site_what },
	{ title: m.showcase_3d_portable_exposure_webmcp, what: m.showcase_3d_portable_exposure_webmcp_what },
	{ title: m.showcase_3d_portable_exposure_mcp, what: m.showcase_3d_portable_exposure_mcp_what },
	{ title: m.showcase_3d_portable_exposure_picture, what: m.showcase_3d_portable_exposure_picture_what },
];
</script>

<div class="page">
	<PageHeader
		title={m.showcase_3d_portable_title()}
		description={m.showcase_3d_portable_description()}
		breadcrumbs={[
			{ label: m.showcase_breadcrumb_home(), href: '/' },
			{ label: m.showcase_breadcrumb_showcases(), href: '/showcases' },
			{ label: m.showcase_3d_breadcrumb(), href: '/showcases/3d' },
			{ label: m.showcase_3d_product_browser_breadcrumb(), href: '/showcases/3d/product-browser' },
			{ label: m.showcase_3d_portable_breadcrumb() },
		]}
	>
		<ShowcaseDocs />
	</PageHeader>

	<Alert
		variant="info"
		title={m.showcase_3d_portable_experimental_title()}
		description={m.showcase_3d_portable_experimental_body()}
	/>

	<section class="section" aria-labelledby="model-title">
		<h2 id="model-title">{m.showcase_3d_portable_model_title()}</h2>
		<p class="lede">{m.showcase_3d_portable_model_body()}</p>
		<dl class="exposures">
			{#each EXPOSURES as exposure (exposure.title)}
				<div>
					<dt>{exposure.title()}</dt>
					<dd>{exposure.what()}</dd>
				</div>
			{/each}
		</dl>
	</section>

	<section class="section" aria-labelledby="handoff-title" data-testid="handoff">
		<h2 id="handoff-title">{m.showcase_3d_portable_handoff_title()}</h2>
		<p class="lede">{m.showcase_3d_portable_handoff_body()}</p>
		<form method="get" class="controls">
			<div class="control grow">
				<span id="handoff-class-label">{m.showcase_3d_portable_handoff_class()}</span>
				<Select
					{options}
					bind:value={chosen}
					name="class"
					aria-label={m.showcase_3d_portable_handoff_class()}
				/>
			</div>
			<Button type="submit" variant="secondary" size="sm">{m.showcase_3d_portable_handoff_apply()}</Button>
		</form>
		<div class="handoff">
			<div class="facts">
				<p>
					<span class="label">{m.showcase_3d_portable_handoff_address()}</span>
					<a href={data.links.address} data-testid="handoff-address">{data.links.address}</a>
				</p>
				<p class="row">
					<a href={data.assistants.chatgpt} rel="noopener" target="_blank">{m.showcase_3d_portable_handoff_chatgpt()}</a>
					<a href={data.assistants.claude} rel="noopener" target="_blank">{m.showcase_3d_portable_handoff_claude()}</a>
				</p>
				<p class="note">{m.showcase_3d_portable_handoff_assistants_note()}</p>
				<p class="row">
					<a href={data.links.state}>{m.showcase_3d_portable_handoff_state()}</a>
					<a href={data.links.picture}>{m.showcase_3d_portable_handoff_picture()}</a>
				</p>
				<span class="label">{m.showcase_3d_portable_handoff_mcp()}</span>
				<CodeBlock code={data.mcpCall} language="json" />
			</div>
			<img
				class="picture"
				src={data.links.picture}
				alt={m.showcase_3d_portable_handoff_picture()}
				data-testid="handoff-picture"
			/>
		</div>
	</section>

	<section class="section" aria-labelledby="mcp-title">
		<h2 id="mcp-title">{m.showcase_3d_portable_mcp_title()}</h2>
		<p class="lede">{m.showcase_3d_portable_mcp_body()}</p>
		<CodeBlock code={data.endpoint} />
		<h3>{m.showcase_3d_portable_mcp_tools()}</h3>
		<dl class="tools">
			{#each data.tools as tool (tool.name)}
				<div>
					<dt><code>{tool.name}</code></dt>
					<dd>{tool.description}</dd>
				</div>
			{/each}
		</dl>
	</section>

	<section class="section" aria-labelledby="webmcp-title">
		<h2 id="webmcp-title">{m.showcase_3d_portable_webmcp_title()}</h2>
		<p class="lede">{m.showcase_3d_portable_webmcp_body()}</p>
		{#if webMcp !== undefined}
			<p class="status" data-testid="webmcp-status" data-present={webMcp ? 'true' : 'false'}>
				{webMcp ? m.showcase_3d_portable_webmcp_present() : m.showcase_3d_portable_webmcp_absent()}
			</p>
		{/if}
		<p>
			<a href={localizeHref(data.links.address.replace(/^https?:\/\/[^/]+/, ''))}>{m.showcase_3d_portable_webmcp_open()}</a>
		</p>
	</section>

	<section class="section" aria-labelledby="discovery-title">
		<h2 id="discovery-title">{m.showcase_3d_portable_discovery_title()}</h2>
		<p class="lede">{m.showcase_3d_portable_discovery_body()}</p>
		<ul class="links">
			<li><a href={data.serverCard}>{m.showcase_3d_portable_discovery_card()}</a></li>
			<li><a href={data.aiCatalog}>{m.showcase_3d_portable_discovery_catalog()}</a></li>
			<li><a href={data.links.state}>{m.showcase_3d_portable_discovery_state()}</a></li>
		</ul>
	</section>
</div>

<style>
	.page {
		max-width: var(--layout-max-width);
		margin: 0 auto;
		padding: var(--spacing-7) var(--spacing-4);
		display: flex;
		flex-direction: column;
		gap: var(--spacing-6);
	}

	.section {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-4);
	}

	h2 {
		font-size: var(--text-fluid-xl);
		color: var(--color-heading);
	}

	h3 {
		font-size: var(--text-fluid-base);
		color: var(--color-heading);
	}

	.lede,
	.note {
		color: var(--color-muted);
		max-width: 70ch;
	}

	.note {
		font-size: var(--text-fluid-sm);
	}

	.exposures,
	.tools {
		display: grid;
		gap: var(--spacing-3);
	}

	.exposures {
		grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
	}

	dt {
		font-weight: 600;
		color: var(--color-heading);
	}

	dd {
		color: var(--color-muted);
	}

	.controls {
		display: flex;
		flex-wrap: wrap;
		align-items: end;
		gap: var(--spacing-4);
	}

	.control {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-1);
		color: var(--color-muted);
		font-size: var(--text-fluid-sm);
	}

	.control.grow {
		flex: 1 1 18rem;
	}

	.handoff {
		display: grid;
		gap: var(--spacing-5);
		grid-template-columns: minmax(0, 1fr);
	}

	@media (min-width: 900px) {
		.handoff {
			grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
			align-items: start;
		}
	}

	.facts {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-3);
		min-width: 0;
	}

	.facts a {
		overflow-wrap: anywhere;
	}

	.label {
		display: block;
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-4);
	}

	.picture {
		width: 100%;
		height: auto;
		border-radius: var(--radius-md);
	}

	.status {
		font-weight: 600;
		color: var(--color-heading);
	}

	.links {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-4);
		list-style: none;
		padding: 0;
	}
</style>
