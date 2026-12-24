<script lang="ts">
import type { Edge, Node } from '@xyflow/svelte';
import {
	BackLink,
	BoundaryFallback,
	Card,
	DiagGrid,
	DiagRow,
	NavGrid,
	NavSection,
	PageHeader,
	ShowcaseDocs,
} from '#lib/components/composites/index.ts';
import { LinkCard } from '#lib/components/index.ts';
import { Body, Cell, Header, HeaderCell, Row, Table } from '#lib/components/primitives/table/index.ts';
import { VizDemoCard } from '#lib/components/showcases/viz-demo/index.ts';
import { DagGraph, FlowDiagram, StateDiagram } from '#lib/components/viz/index.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { HANDSHAKE_STEPS, TOOL_CARDS } from '#lib/showcases/mcp/tool-cards.ts';

// Registry data arrives projected from +page.server.ts — the registry JSON
// itself must never enter the client module graph (dev-server fs.allow 403).
let { data } = $props();

const connect = $derived(data.connect);

const sections = $derived([
	{ id: 'connect', label: connect.title },
	{ id: 'registry-dag', label: 'Dependency Graph' },
	{ id: 'architecture', label: 'Architecture' },
	{ id: 'tools-protocol', label: 'Tools & Protocol' },
]);

const stats = $derived(data.stats);
// Records without an edge are named under the graph instead of crowding it.
const connectedIds = $derived(new Set(data.dag.edges.flatMap((e) => [e.source, e.target])));
const dagData = $derived({ ...data.dag, nodes: data.dag.nodes.filter((n) => connectedIds.has(n.id)) });
const undrawn = $derived(data.dag.nodes.filter((n) => !connectedIds.has(n.id)));

function adoptedBy(id: string): string {
	return (
		data.patterns
			.filter((p) => p.adopts.includes(id))
			.map((p) => p.id)
			.join(', ') || '—'
	);
}

const archNodes: Node[] = [
	{
		id: 'client',
		type: 'flow',
		position: { x: 250, y: 0 },
		data: { label: 'Claude Code (MCP client)', variant: 'terminal' },
	},
	{ id: 'spawn', type: 'flow', position: { x: 250, y: 100 }, data: { label: 'podman run -i --rm' } },
	{ id: 'container', type: 'flow', position: { x: 250, y: 200 }, data: { label: 'Ephemeral bun container' } },
	{ id: 'server', type: 'flow', position: { x: 250, y: 300 }, data: { label: 'server.ts → official SDK (bundled)' } },
	{ id: 'tools', type: 'flow', position: { x: 250, y: 400 }, data: { label: '6 read-only tools' } },
	{ id: 'registry', type: 'flow', position: { x: 80, y: 500 }, data: { label: 'registry.json' } },
	{ id: 'files', type: 'flow', position: { x: 420, y: 500 }, data: { label: 'Repo file excerpts' } },
	{
		id: 'response',
		type: 'flow',
		position: { x: 250, y: 600 },
		data: { label: 'Text result to client', variant: 'terminal' },
	},
];

const archEdges: Edge[] = [
	{ id: 'e-client-spawn', source: 'client', target: 'spawn', type: 'smoothstep' },
	{ id: 'e-spawn-container', source: 'spawn', target: 'container', type: 'smoothstep', label: 'repo :ro, no network' },
	{ id: 'e-container-server', source: 'container', target: 'server', type: 'smoothstep' },
	{ id: 'e-server-tools', source: 'server', target: 'tools', type: 'smoothstep' },
	{ id: 'e-tools-registry', source: 'tools', target: 'registry', type: 'smoothstep' },
	{ id: 'e-tools-files', source: 'tools', target: 'files', type: 'smoothstep' },
	{ id: 'e-registry-response', source: 'registry', target: 'response', type: 'smoothstep' },
	{ id: 'e-files-response', source: 'files', target: 'response', type: 'smoothstep' },
	{
		id: 'e-response-client',
		source: 'response',
		target: 'client',
		type: 'smoothstep',
		label: 'NDJSON over stdio',
		animated: true,
	},
];

// Handshake sequence, as exercised by mcp/smoke.ts (StateDiagram)
const handshakeNodes: Node[] = [
	{ id: 'start', type: 'start', position: { x: 0, y: 60 }, data: { variant: 'start' } },
	{ id: 'initialize', type: 'state', position: { x: 100, y: 50 }, data: { label: 'initialize', variant: 'state' } },
	{ id: 'initialized', type: 'state', position: { x: 290, y: 50 }, data: { label: 'initialized', variant: 'state' } },
	{ id: 'tools-list', type: 'state', position: { x: 480, y: 50 }, data: { label: 'tools/list', variant: 'state' } },
	{ id: 'tools-call', type: 'state', position: { x: 660, y: 50 }, data: { label: 'tools/call', variant: 'state' } },
	{ id: 'end', type: 'end', position: { x: 840, y: 60 }, data: { variant: 'end' } },
];

const handshakeEdges: Edge[] = [
	{ id: 'h-start', source: 'start', target: 'initialize', type: 'smoothstep', label: 'spawn' },
	{ id: 'h-init', source: 'initialize', target: 'initialized', type: 'smoothstep', label: 'version + instructions' },
	{ id: 'h-list', source: 'initialized', target: 'tools-list', type: 'smoothstep', label: 'no reply' },
	{ id: 'h-call', source: 'tools-list', target: 'tools-call', type: 'smoothstep', label: '9 tool defs' },
	{ id: 'h-end', source: 'tools-call', target: 'end', type: 'smoothstep', label: 'stdin EOF, exit 0', animated: true },
];
</script>

<div class="page">
	<PageHeader
		title={m.showcase_mcp_title()}
		description={m.showcase_mcp_description()}
		breadcrumbs={[
			{ label: m.nav_home(), href: '/' },
			{ label: m.showcase_breadcrumb_showcases(), href: '/showcases' },
			{ label: m.showcase_mcp_title() }
		]}
	>
		<ShowcaseDocs />
	</PageHeader>

	<NavSection {sections} />

	<svelte:boundary>
	<main class="content">
		<section id="connect" class="section">
			<h2 class="section-title">{connect.title}</h2>
			<p class="section-description">{connect.intro}</p>
			<div class="connect">
				<Table>
					<Header>
						<Row hoverable={false}>
							<HeaderCell>{connect.optionHeader}</HeaderCell>
							<HeaderCell>{connect.whenHeader}</HeaderCell>
							<HeaderCell>{connect.needsHeader}</HeaderCell>
						</Row>
					</Header>
					<Body>
						<Row>
							<Cell><strong>{connect.hostedName}</strong></Cell>
							<Cell>{connect.hostedWhen}</Cell>
							<Cell>{connect.hostedNeeds}</Cell>
						</Row>
						<Row>
							<Cell>{connect.containerName}</Cell>
							<Cell>{connect.containerWhen}</Cell>
							<Cell>{connect.containerNeeds}</Cell>
						</Row>
						<Row>
							<Cell>{connect.packageName}</Cell>
							<Cell>{connect.packageWhen}</Cell>
							<Cell>{connect.packageNeeds}</Cell>
						</Row>
					</Body>
				</Table>

				<div class="connect-step">
					<h3 class="connect-heading">{connect.hostedHeading}</h3>
					<pre class="connect-code"><code>{connect.hostedCommand}</code></pre>
					<p class="dag-caption">{connect.hostedOther}</p>
					<pre class="connect-code"><code>{connect.hostedEndpoint}</code></pre>
				</div>

				<div class="connect-step">
					<h3 class="connect-heading">{connect.containerHeading}</h3>
					<pre class="connect-code"><code>{connect.containerCommand}</code></pre>
					<p class="dag-caption">{connect.containerBody}</p>
				</div>

				<div class="connect-step">
					<h3 class="connect-heading">{connect.othersHeading}</h3>
					<p class="dag-caption">
						{connect.othersModeling}
						<a class="connect-link" href={localizeHref('/showcases/3d/mcp')}>{connect.othersModelingLink}</a>
					</p>
					<p class="dag-caption">{connect.othersRest}</p>
				</div>
			</div>
		</section>

		<div class="stats-grid" role="group" aria-label="Registry statistics">
			<div class="stat-card">
				<span class="stat-value">{stats.patternCount}</span>
				<span class="stat-label">Patterns</span>
			</div>
			<div class="stat-card">
				<span class="stat-value">{stats.deepCount}</span>
				<span class="stat-label">Deep cards</span>
			</div>
			<div class="stat-card">
				<span class="stat-value">{stats.lightCount}</span>
				<span class="stat-label">Index rows</span>
			</div>
			<div class="stat-card">
				<span class="stat-value">{stats.categoryCount}</span>
				<span class="stat-label">Categories</span>
			</div>
			<div class="stat-card">
				<span class="stat-value">{stats.edgeCount}</span>
				<span class="stat-label">Dependency edges</span>
			</div>
			<div class="stat-card">
				<span class="stat-value">{stats.invariantCount}</span>
				<span class="stat-label">Invariants</span>
			</div>
		</div>
		<div class="cat-chips" aria-label="Patterns per category">
			{#each stats.categories as category}
				<span class="cat-chip">{category.name} · {category.count}</span>
			{/each}
		</div>
		<p class="lead">
			Every number on this page is computed live from <code>pattern-library/registry.json</code> — the same file the
			MCP server reads.
		</p>

		<section id="registry-dag" class="section">
			<h2 class="section-title">{m.showcase_mcp_section_dag()}</h2>
			<p class="section-description">
				The registry's adoption graph (builds on, composes, specializes) — arrows point adopted → adopter; node
				color marks DAG layer, not category.
			</p>

			<div class="demos">
				<VizDemoCard
					title="Registry Dependency DAG"
					description="Live projection of pattern-library/registry.json. Emulating a pattern means building its ancestors first."
				>
					{#snippet visualization()}
						<DagGraph data={dagData} ariaLabel="Pattern dependency graph of the MCP registry" />
					{/snippet}
					{#snippet dataTable()}
						<Table>
							<Header>
								<Row hoverable={false}>
									<HeaderCell>Pattern</HeaderCell>
									<HeaderCell>Tier</HeaderCell>
									<HeaderCell>Category</HeaderCell>
									<HeaderCell>Adopts</HeaderCell>
									<HeaderCell>Adopted By</HeaderCell>
								</Row>
							</Header>
							<Body>
								{#each data.patterns as pattern}
									<Row>
										<Cell><code>{pattern.id}</code></Cell>
										<Cell>{pattern.tier}</Cell>
										<Cell>{pattern.category}</Cell>
										<Cell>{pattern.adopts.join(', ') || '—'}</Cell>
										<Cell>{adoptedBy(pattern.id)}</Cell>
									</Row>
								{/each}
							</Body>
						</Table>
					{/snippet}
					{#snippet code()}
						<pre><code>{`// #lib/showcases/mcp/registry-viz.ts — projected server-side in +page.server.ts
const dagData = toDagData(registry); // deep-tier subgraph only
// nodes: deep.map((p) => ({ id: p.id, label: p.short_title, group: p.category }))
// edges: deep.flatMap((p) => adoptionTargets(p).map((e) => ({ source: e.id, target: p.id })))

<DagGraph data={dagData} ariaLabel="Pattern dependency graph" />`}</code></pre>
					{/snippet}
				</VizDemoCard>
				<p class="dag-caption">
					This graph is a showcase of the DAG renderer. To follow one record's composition, dependencies,
					evidence or adoption plan, open it in the <a href="/ontology">Ontology Atlas</a>.
				</p>
				{#if undrawn.length > 0}
					<p class="dag-caption">
						{undrawn.length} of {stats.deepCount} deep patterns ({undrawn.map((n) => n.id).join(', ')}) have no
						dependency edges and are not drawn above. The {stats.lightCount} light index rows are not graphed —
						the Data tab lists every pattern of both tiers.
					</p>
				{/if}
			</div>
		</section>

		<section id="architecture" class="section">
			<h2 class="section-title">{m.showcase_mcp_section_architecture()}</h2>
			<p class="section-description">
				One tool call's journey through the ephemeral, read-only server container.
			</p>

			<div class="demos">
				<VizDemoCard
					title="Spawn-per-session Architecture"
					description="Kernel-enforced isolation: the server can read the repo and nothing else — no network, no writes, no persistence."
				>
					{#snippet visualization()}
						<FlowDiagram nodes={archNodes} edges={archEdges} ariaLabel="MCP server container architecture" />
					{/snippet}
					{#snippet dataTable()}
						<DiagGrid>
							<DiagRow label="Image"><code>docker.io/oven/bun:1.4.5</code></DiagRow>
							<DiagRow label="Mount"><code>{'-v <repo>:/v10r:ro'}</code></DiagRow>
							<DiagRow label="Network"><code>--network=none</code></DiagRow>
							<DiagRow label="Entry"><code>bun /v10r/mcp/server.ts</code> (starts the bundled official SDK)</DiagRow>
							<DiagRow label="Lifecycle"><code>--rm</code> · exits on stdin EOF / SIGTERM / SIGINT</DiagRow>
						</DiagGrid>
					{/snippet}
					{#snippet code()}
						<pre><code>{`podman run -i --rm --network=none \\
  -v <repo>:/v10r:ro \\
  docker.io/oven/bun:1.4.5 bun /v10r/mcp/server.ts`}</code></pre>
					{/snippet}
				</VizDemoCard>
			</div>
		</section>

		<section id="tools-protocol" class="section">
			<h2 class="section-title">{m.showcase_mcp_section_tools()}</h2>
			<p class="section-description">
				The nine read-only tools the server advertises, and the JSON-RPC handshake every session starts with.
			</p>

			<div class="tool-grid">
				{#each TOOL_CARDS as tool}
					<Card>
						{#snippet header()}
							<div class="tool-header">
								<span class="{tool.icon} text-icon-sm tool-icon" aria-hidden="true"></span>
								<code class="tool-name">{tool.name}</code>
							</div>
						{/snippet}
						<p class="tool-summary">{tool.summary}</p>
						<DiagGrid>
							{#each tool.params as param}
								<DiagRow label={param.name}>{param.detail}</DiagRow>
							{/each}
						</DiagGrid>
					</Card>
				{/each}
			</div>

			<div class="demos">
				<VizDemoCard
					title="MCP Handshake"
					description="The client → server sequence mcp/smoke.ts exercises. Notifications get no reply; tools/call repeats per invocation."
				>
					{#snippet visualization()}
						<StateDiagram nodes={handshakeNodes} edges={handshakeEdges} ariaLabel="MCP JSON-RPC handshake sequence" />
					{/snippet}
					{#snippet dataTable()}
						<Table>
							<Header>
								<Row hoverable={false}>
									<HeaderCell>Method</HeaderCell>
									<HeaderCell>Kind</HeaderCell>
									<HeaderCell>Purpose</HeaderCell>
								</Row>
							</Header>
							<Body>
								{#each HANDSHAKE_STEPS as step}
									<Row>
										<Cell><code>{step.method}</code></Cell>
										<Cell>{step.kind}</Cell>
										<Cell>{step.purpose}</Cell>
									</Row>
								{/each}
							</Body>
						</Table>
					{/snippet}
				</VizDemoCard>
			</div>
		</section>
	</main>

	{#snippet failed(error, reset)}
		<BoundaryFallback
			title="Visualization failed to render"
			description="The registry data may be in an unexpected format."
			{reset}
		/>
	{/snippet}
	</svelte:boundary>

	<section class="section" aria-labelledby="mcp-related">
		<h2 id="mcp-related" class="section-title">{m.showcase_mcp_related_heading()}</h2>
		<NavGrid>
			<LinkCard
				href="/showcases/3d/mcp"
				icon="i-lucide-box"
				title={m.showcase_3d_tab_mcp()}
				description={m.showcase_3d_card_mcp_desc()}
			/>
		</NavGrid>
	</section>

	<BackLink href="/showcases" label={m.showcase_breadcrumb_showcases()} />
</div>

<style>
	.page {
		width: 100%;
		max-width: var(--layout-max-width);
		margin: 0 auto;
		padding: var(--spacing-7) var(--spacing-4);
		box-sizing: border-box;
	}

	.stats-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
		gap: var(--spacing-3);
		margin-bottom: var(--spacing-3);
	}

	.stat-card {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-1);
		padding: var(--spacing-4);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-lg);
		background: var(--surface-1);
	}

	.stat-value {
		font-size: var(--text-fluid-2xl);
		font-weight: 700;
		color: var(--color-fg);
		line-height: 1;
	}

	.stat-label {
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
	}

	.cat-chips {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2);
		margin-bottom: var(--spacing-4);
	}

	.cat-chip {
		padding: var(--spacing-1) var(--spacing-3);
		border-radius: var(--radius-full);
		background: var(--color-subtle);
		color: var(--color-muted);
		font-size: var(--text-fluid-xs);
	}

	.lead {
		margin: 0 0 var(--spacing-8) 0;
		font-size: var(--text-fluid-base);
		color: var(--color-muted);
		line-height: 1.6;
	}

	.lead code,
	.section-description code {
		background: var(--color-subtle);
		padding: 0.15em 0.4em;
		border-radius: var(--radius-sm);
		font-size: 0.9em;
	}

	.section {
		scroll-margin-top: 5rem;
		margin-bottom: var(--spacing-8);
	}

	.section-title {
		font-size: var(--text-fluid-2xl);
		font-weight: 700;
		margin: 0 0 var(--spacing-2) 0;
		color: var(--color-fg);
	}

	.section-description {
		margin: 0 0 var(--spacing-7) 0;
		font-size: var(--text-fluid-base);
		color: var(--color-muted);
		line-height: 1.6;
	}

	.demos {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-4);
	}

	.dag-caption {
		margin: 0;
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
		line-height: 1.5;
	}

	.connect {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-6);
	}

	.connect-step {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-2);
	}

	.connect-heading {
		margin: 0;
		font-size: var(--text-fluid-lg);
		font-weight: 600;
		color: var(--color-fg);
	}

	.connect-code {
		margin: 0;
		padding: var(--spacing-2) var(--spacing-3);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-md);
		background: var(--color-subtle);
		font-family: var(--font-mono);
		font-size: var(--text-fluid-xs);
		overflow-x: auto;
		white-space: pre;
	}

	.connect-link {
		color: var(--color-primary);
	}

	.tool-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(18rem, 1fr));
		gap: var(--spacing-4);
		margin-bottom: var(--spacing-6);
	}

	.tool-header {
		display: flex;
		align-items: center;
		gap: var(--spacing-2);
	}

	.tool-icon {
		color: var(--color-primary);
		flex-shrink: 0;
	}

	.tool-name {
		font-size: var(--text-fluid-sm);
		font-weight: 600;
		color: var(--color-fg);
		word-break: break-all;
	}

	.tool-summary {
		margin: 0 0 var(--spacing-3) 0;
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
		line-height: 1.5;
	}

	@media (min-width: 768px) {
		.page {
			padding: var(--spacing-7);
		}
	}

	@media (max-width: 640px) {
		.page {
			padding: var(--spacing-4);
		}
	}
</style>
