<script lang="ts">
import type { HomeGateways } from './home-gateways.ts';

let { taxonomy }: { taxonomy: HomeGateways['taxonomy'] } = $props();
</script>

<section class="home-taxonomy" aria-labelledby="home-taxonomy-title">
	<header class="home-band-header">
		<h2 class="home-band-title" id="home-taxonomy-title">{taxonomy.title}</h2>
		<p class="home-band-subtitle">{taxonomy.subtitle}</p>
	</header>
	<div class="tx-grid">
		{#each taxonomy.zones as zone}
			<article class="tx-zone">
				<h3 class="tx-zone-name">{zone.name}</h3>
				<ul class="tx-capabilities">
					{#each zone.capabilities as cap}
						<li class="tx-capability">
							<span class="tx-icon {cap.icon}" aria-hidden="true"></span>
							<span><span class="tx-label">{cap.label}</span> <span class="tx-desc">{cap.desc}</span></span>
						</li>
					{/each}
				</ul>
			</article>
		{/each}
	</div>
</section>
