<script lang="ts">
import '#lib/components/composites/read-aloud/read-aloud.css';
import * as m from '#lib/paraglide/messages.js';
import { attachReadAloud } from '#lib/read-aloud/attach.ts';
import { fadeIn } from '../_components/fadeIn';
import { HOME_READING } from './home-reading.ts';

/** This section's Read aloud control, drawn on the server (`+page.server.ts`) and placed as HTML. */
let { readAloud, connect }: { readAloud: string; connect: string } = $props();
let section = $state<HTMLElement>();
$effect(() => (section ? attachReadAloud(section) : undefined));

const sites = [
	{ name: 'LYNX', href: 'https://v4.lynxware.org/', host: 'v4.lynxware.org', context: m.home_instances_lynx_context },
	{ name: 'Densho', href: 'https://www.densho.media/', host: 'densho.media', context: m.home_instances_densho_context },
];
</script>

<section class="instances" use:fadeIn bind:this={section}>
	<header class="instances-header" id={HOME_READING[0]}>
		<h2 class="instances-title">{m.home_instances_title()}</h2>
		<p class="instances-subtitle">{m.home_instances_subtitle()}</p>
		{@html readAloud}
	</header>

	<p class="instances-description" id={HOME_READING[1]}>
		{m.home_instances_description()}
	</p>

	{@html connect}

	<div class="wild-section">
		<h3 class="wild-label">{m.home_instances_practical_example()}</h3>

		<div class="instances-row">
			{#each sites as site (site.href)}
				<article class="instance-card">
					<h4 class="instance-name">{site.name}</h4>
					<p class="wild-context">{site.context()}</p>
					<a class="wild-link" href={site.href} target="_blank" rel="noopener noreferrer">
						<span class="wild-link-icon i-lucide-external-link" aria-hidden="true"></span>
						<span>{site.host}</span>
					</a>
				</article>
			{/each}
		</div>
	</div>
</section>

<style>
	.instances-title,
	.wild-label,
	.wild-link {
		font-family: var(--font-mono, ui-monospace, monospace);
	}

	.instances {
		padding: var(--spacing-5) var(--spacing-fluid-3) var(--spacing-8);
		width: 100%;
		max-width: 80rem;
		margin: 0 auto;
	}

	.instances-header {
		text-align: center;
		margin-bottom: var(--spacing-7);
	}

	.instances-title {
		font-size: var(--text-fluid-base);
		letter-spacing: 0.2em;
		color: var(--color-fg);
		margin: 0 0 var(--spacing-2);
	}

	.instances-subtitle {
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
		margin: 0;
	}

	.instances-header :global(.read-aloud) {
		margin-top: var(--spacing-3);
	}

	.instances-description {
		max-width: 52ch;
		margin: 0 auto;
		text-align: center;
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
		line-height: 1.6;
	}

	.instances-row {
		display: flex;
		flex-direction: column;
		align-items: stretch;
		gap: var(--spacing-5);
	}

	@media (min-width: 640px) {
		.instances-row {
			flex-direction: row;
			align-items: stretch;
		}
	}

	.wild-section {
		margin-top: var(--spacing-7);
		display: flex;
		flex-direction: column;
		gap: var(--spacing-4);
	}

	.wild-label {
		font-size: var(--text-fluid-xs);
		letter-spacing: 0.2em;
		color: var(--color-muted);
		margin: 0;
		text-align: center;
	}

	.wild-context {
		font-size: var(--text-fluid-sm);
		line-height: 1.5;
		color: var(--color-muted);
		margin: 0;
	}

	.wild-link {
		display: inline-flex;
		align-items: center;
		gap: var(--spacing-2);
		width: fit-content;
		min-height: 44px;
		font-size: var(--text-fluid-sm);
		color: var(--color-primary);
		text-decoration: none;
		letter-spacing: 0.05em;
	}

	.wild-link:hover {
		text-decoration: underline;
	}

	.wild-link-icon {
		width: 0.875rem;
		height: 0.875rem;
		flex-shrink: 0;
	}

	.instance-card {
		position: relative;
		flex: 1;
		border: 1px solid var(--color-border);
		padding: var(--spacing-5);
		display: flex;
		flex-direction: column;
		gap: var(--spacing-4);
		transition: border-color var(--duration-fast) ease-out;
	}

	.instance-card:hover {
		border-color: var(--color-primary);
	}

	.instance-name {
		font-size: var(--text-fluid-lg);
		font-weight: 700;
		color: var(--color-fg);
		margin: 0;
		line-height: 1.2;
	}
</style>
