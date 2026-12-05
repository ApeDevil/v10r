<script lang="ts">
import { detectModelContext } from '#lib/client-actions/model-context.ts';
import { Alert, PageHeader, ShowcaseDocs } from '#lib/components/composites/index.ts';
import { PageContainer } from '#lib/components/layout/index.ts';
import { Badge, Button } from '#lib/components/primitives/index.ts';
import { ROUND_CONFIGURATIONS } from '#lib/experiences/experiment-rounds.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { page } from '$app/state';
import GlyphTurntablePage from '../_components/GlyphTurntablePage.svelte';
import HeatFlowCalculatorPage from '../_components/HeatFlowCalculatorPage.svelte';
import LitCubePage from '../_components/LitCubePage.svelte';
import PipeSpecificationPage from '../_components/PipeSpecificationPage.svelte';
import StaticImagePage from '../_components/StaticImagePage.svelte';

let { data } = $props();

const experiment = $derived(data.experiment);
const lab = $derived(data.view === 'lab' ? data.lab : undefined);
const active = $derived(ROUND_CONFIGURATIONS[experiment.round]);
const here = $derived(page.url.pathname);

/** What this browser offers, found out after hydration; nothing asks the GPU who it is. */
let runtime = $state<{ webMcp: boolean; webgl2: boolean; webgl: boolean; reducedMotion: boolean }>();
$effect(() => {
	const canvas = document.createElement('canvas');
	const has = (kind: 'webgl2' | 'webgl') => {
		try {
			return canvas.getContext(kind) !== null;
		} catch {
			return false;
		}
	};
	const webgl2 = has('webgl2');
	runtime = {
		webMcp: detectModelContext() !== null,
		webgl2,
		webgl: webgl2 || has('webgl'),
		reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
	};
});

const pin = (round: string) => `/api/experiences/round/${round}?return=${encodeURIComponent(here)}`;
const yesNo = (value: boolean) => (value ? m.showcase_experiences_yes() : m.showcase_experiences_no());
</script>

{#if data.view === 'experience'}
	{#if data.id === 'static-image'}
		<StaticImagePage initial={data.initial} addressIssues={data.addressIssues} />
	{:else if data.id === 'pipe-specification'}
		<PipeSpecificationPage initial={data.initial} addressIssues={data.addressIssues} />
	{:else if data.id === 'heat-flow-calculator'}
		<HeatFlowCalculatorPage initial={data.initial} addressIssues={data.addressIssues} />
	{:else if data.id === 'glyph-turntable'}
		<GlyphTurntablePage initial={data.initial} addressIssues={data.addressIssues} />
	{:else if data.id === 'lit-cube'}
		<LitCubePage initial={data.initial} addressIssues={data.addressIssues} />
	{/if}
{:else if lab}
	<PageContainer width="default" class="pt-7">
		<PageHeader
			title={m.showcase_experiences_title()}
			description={m.showcase_experiences_description()}
			breadcrumbs={[
				{ label: m.showcase_breadcrumb_home(), href: '/' },
				{ label: m.showcase_breadcrumb_showcases(), href: '/showcases' },
				{ label: m.showcase_experiences_breadcrumb() },
			]}
		>
			<ShowcaseDocs />
		</PageHeader>

		<div class="lab">
			<Alert variant="info" title={m.showcase_experiences_experimental_title()} description={m.showcase_experiences_experimental_body()} />

			<section class="section" aria-labelledby="rounds-title" data-testid="lab-rounds">
				<h2 id="rounds-title">{m.showcase_experiences_rounds_title()}</h2>
				<p class="lede">{m.showcase_experiences_rounds_body()}</p>
				<p class="current" data-testid="lab-current-round" data-round={experiment.round} data-pinned={experiment.pinned}>
					<Badge variant={experiment.pinned ? 'warning' : 'secondary'}>{active.code}</Badge>
					{experiment.surface
						? experiment.pinned
							? m.showcase_experiences_round_pinned({ title: active.title })
							: m.showcase_experiences_round_default({ title: active.title })
						: m.showcase_experiences_surface_off()}
				</p>
				<ul class="rounds">
					{#each lab.rounds as round (round.round)}
						<li class:active={round.round === experiment.round} data-testid={`round-${round.round}`}>
							<div class="round-head">
								<strong>{round.code} · {round.title}</strong>
								<Button href={pin(round.round)} variant={round.round === experiment.round ? 'primary' : 'secondary'} size="sm" data-sveltekit-reload>
									{m.showcase_experiences_round_pin()}
								</Button>
							</div>
							<p>{round.purpose}</p>
							<p class="small">{round.hostConnection}</p>
							<p class="small flags">
								<span>{m.showcase_experiences_flag_site_tools()}: {yesNo(round.siteTools)}</span>
								<span>{m.showcase_experiences_flag_hints()}: {yesNo(round.discoveryHints)}</span>
								<span>{m.showcase_experiences_flag_mcp()}: {yesNo(round.handoffNamesMcp)}</span>
							</p>
						</li>
					{/each}
				</ul>
				{#if experiment.pinned}
					<p><a href={pin('clear')} data-sveltekit-reload>{m.showcase_experiences_round_clear()}</a></p>
				{/if}
			</section>

			<section class="section" aria-labelledby="experiences-title" data-testid="lab-experiences">
				<h2 id="experiences-title">{m.showcase_experiences_list_title()}</h2>
				<p class="lede">{m.showcase_experiences_list_body()}</p>
				<ul class="experiences">
					{#each lab.experiences as entry (entry.id)}
						<li data-testid={`lab-experience-${entry.id}`}>
							<div class="round-head">
								<Badge variant="secondary">{entry.code}</Badge>
								<a href={localizeHref(entry.page)}><strong>{entry.title}</strong></a>
							</div>
							<p>{entry.demonstrates}</p>
							<p class="small">
								{m.showcase_experiences_rendering()}: <code>{entry.rendering}</code> ·
								{m.showcase_experiences_actions()}: <code>{entry.actions.join(', ')}</code> ·
								{m.showcase_experiences_view()}: <code>{entry.view}</code>
							</p>
							<p class="row small">
								<a href={entry.state}>{m.showcase_experiences_handoff_state()}</a>
								{#if entry.picture}<a href={entry.picture}>{m.showcase_experiences_handoff_picture()}</a>{/if}
								{#if entry.id === 'pipe-specification'}
									<a href={`${localizeHref(entry.page)}?webmcp=declarative`}>{m.showcase_experiences_variant_declarative()}</a>
								{/if}
								{#if entry.id === 'lit-cube'}
									<a href={`${localizeHref(entry.page)}?rendering=svg`}>{m.showcase_experiences_variant_svg()}</a>
								{/if}
							</p>
						</li>
					{/each}
				</ul>
			</section>

			<section class="section" aria-labelledby="runtime-title" data-testid="lab-runtime">
				<h2 id="runtime-title">{m.showcase_experiences_runtime_title()}</h2>
				<p class="lede">{m.showcase_experiences_runtime_body()}</p>
				{#if runtime}
					<dl class="facts">
						<div><dt>WebMCP (<code>navigator.modelContext</code>)</dt><dd data-testid="runtime-webmcp">{yesNo(runtime.webMcp)}</dd></div>
						<div><dt>WebGL 2</dt><dd data-testid="runtime-webgl2">{yesNo(runtime.webgl2)}</dd></div>
						<div><dt>WebGL</dt><dd data-testid="runtime-webgl">{yesNo(runtime.webgl)}</dd></div>
						<div><dt>{m.showcase_experiences_runtime_motion()}</dt><dd>{yesNo(runtime.reducedMotion)}</dd></div>
					</dl>
				{/if}
			</section>

			<section class="section" aria-labelledby="mcp-title" data-testid="lab-mcp">
				<h2 id="mcp-title">{m.showcase_experiences_mcp_title()}</h2>
				<p class="lede">{m.showcase_experiences_mcp_body()}</p>
				<pre class="call"><code data-testid="lab-endpoint">{lab.endpoint}</code></pre>
				<dl class="tools">
					{#each lab.tools as tool (tool.name)}
						<div>
							<dt><code>{tool.name}</code></dt>
							<dd>{tool.description}</dd>
						</div>
					{/each}
				</dl>
				<ul class="row links">
					<li><a href={lab.serverCard}>{m.showcase_experiences_discovery_card()}</a></li>
					<li><a href={lab.aiCatalog}>{m.showcase_experiences_discovery_catalog()}</a></li>
				</ul>
			</section>

			<section class="section" aria-labelledby="acceptance-title">
				<h2 id="acceptance-title">{m.showcase_experiences_acceptance_title()}</h2>
				<ol class="steps">
					<li>{m.showcase_experiences_acceptance_step_pin()}</li>
					<li>{m.showcase_experiences_acceptance_step_host()}</li>
					<li>{m.showcase_experiences_acceptance_step_prompt()}</li>
					<li>{m.showcase_experiences_acceptance_step_embed()}</li>
					<li>{m.showcase_experiences_acceptance_step_record()}</li>
				</ol>
			</section>
		</div>
	</PageContainer>
{/if}

<style>
	.lab {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-6);
		padding-bottom: var(--spacing-7);
	}

	.section {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-3);
	}

	h2 {
		font-size: var(--text-fluid-xl);
		color: var(--color-heading);
	}

	.lede {
		color: var(--color-muted);
		max-width: 70ch;
	}

	.small {
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
	}

	.current {
		display: flex;
		align-items: center;
		gap: var(--spacing-2);
		font-weight: 600;
	}

	.rounds,
	.experiences {
		display: grid;
		gap: var(--spacing-3);
		grid-template-columns: repeat(auto-fill, minmax(18rem, 1fr));
		list-style: none;
		padding: 0;
	}

	.rounds li,
	.experiences li {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-2);
		padding: var(--spacing-4);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-md);
	}

	.rounds li.active {
		border-color: var(--color-primary);
	}

	.round-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--spacing-2);
	}

	.flags,
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-3);
	}

	.links {
		list-style: none;
		padding: 0;
	}

	.facts,
	.tools {
		display: grid;
		gap: var(--spacing-2);
	}

	dt {
		font-weight: 600;
		color: var(--color-heading);
	}

	dd {
		color: var(--color-muted);
	}

	.call {
		overflow-x: auto;
		padding: var(--spacing-3);
		border-radius: var(--radius-md);
		background: var(--color-subtle);
	}

	.steps {
		padding-left: 1.25rem;
		display: grid;
		gap: var(--spacing-2);
		max-width: 70ch;
	}

	a {
		overflow-wrap: anywhere;
	}
</style>
