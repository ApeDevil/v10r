<script lang="ts">
import DisciplinePreview from './DisciplinePreview.svelte';
import type { HomeGateways } from './home-gateways.ts';

let { disciplines }: { disciplines: HomeGateways['disciplines'] } = $props();
</script>

<section class="home-disciplines" aria-labelledby="home-disciplines-title">
	<header class="home-band-header">
		<h2 class="home-band-title" id="home-disciplines-title">{disciplines.title}</h2>
		<p class="home-band-subtitle">{disciplines.subtitle}</p>
	</header>
	<ul class="gw-grid">
		{#each disciplines.gateways as gateway}
			<li>
				<a class="gw-card focus-ring" href={gateway.link} data-discipline={gateway.href.slice(1)}>
					<DisciplinePreview href={gateway.href} />
					<span class="gw-head">
						<span class="gw-numeral" aria-hidden="true">{gateway.numeral}</span>
						<span class="gw-label">{gateway.label}</span>
					</span>
					<span class="gw-why">{gateway.why}</span>
					<span class="gw-open" aria-hidden="true">{disciplines.open} <span class="gw-arrow i-lucide-arrow-right"></span></span>
				</a>
			</li>
		{/each}
	</ul>
</section>
