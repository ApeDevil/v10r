<script lang="ts">
import type { StackOverview } from './stack-overview.ts';

let { overview }: { overview: StackOverview } = $props();
</script>

<section class="stack-overview" aria-labelledby="stack-overview-title">
	<header>
		<h2 id="stack-overview-title">{overview.title}</h2>
		<p class="subtitle">{overview.subtitle}</p>
	</header>
	<div class="grid">
		{#each overview.zones as zone}
			<article class="zone">
				<h3 class="zone-name">{zone.name}</h3>
				<ul class="capabilities">
					{#each zone.capabilities as cap}
						<li class="capability">
							<span class="icon {cap.icon}" aria-hidden="true"></span>
							<span><span class="label">{cap.label}</span> <span class="desc">{cap.desc}</span></span>
						</li>
					{/each}
				</ul>
			</article>
		{/each}
	</div>
</section>

<style>
	.stack-overview {
		margin-bottom: var(--spacing-7);
	}

	h2 {
		margin: 0 0 var(--spacing-1);
		font-size: var(--text-h2);
		font-weight: 600;
	}

	.subtitle {
		margin: 0 0 var(--spacing-5);
		color: var(--color-muted);
	}

	.grid {
		display: grid;
		grid-template-columns: 1fr;
		gap: var(--spacing-5);
	}

	@media (min-width: 640px) {
		.grid {
			grid-template-columns: repeat(2, 1fr);
		}
	}

	@media (min-width: 1024px) {
		.grid {
			grid-template-columns: repeat(3, 1fr);
		}
	}

	.zone {
		border: 1px solid var(--color-border);
		padding: var(--spacing-5);
	}

	.zone-name {
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-fluid-xs);
		letter-spacing: 0.15em;
		margin: 0 0 var(--spacing-4);
		padding-bottom: var(--spacing-3);
		border-bottom: 1px solid var(--color-border);
	}

	.capabilities {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--spacing-3);
	}

	.capability {
		display: flex;
		align-items: flex-start;
		gap: var(--spacing-3);
	}

	.icon {
		width: 1.25rem;
		height: 1.25rem;
		flex-shrink: 0;
		margin-top: 2px;
	}

	.label {
		font-weight: 600;
	}

	.desc {
		color: var(--color-muted);
		margin-left: var(--spacing-1);
	}
</style>
