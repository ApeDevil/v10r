<script lang="ts">
import type { HomeGateways } from './home-gateways.ts';

let { showcases }: { showcases: HomeGateways['showcases'] } = $props();
</script>

<section class="home-showcases" aria-labelledby="home-showcases-title">
	<header class="home-band-header">
		<h2 class="home-band-title" id="home-showcases-title">{showcases.title}</h2>
		<p class="home-band-subtitle">{showcases.subtitle}</p>
	</header>
	<div class="sc-directions">
		{#each showcases.directions as direction}
			<section class="sc-direction" aria-labelledby="home-showcases-{direction.id}">
				<h3 class="sc-direction-title" id="home-showcases-{direction.id}">
					<a class="focus-ring" href={direction.link}>{direction.label}</a>
				</h3>
				<ul class="sc-list">
					{#each direction.named as card}
						<li>
							<a class="sc-link focus-ring" href={card.link}>
								<span class="sc-icon {card.icon}" aria-hidden="true"></span>
								<span>{card.title}</span>
							</a>
						</li>
					{/each}
					{#if direction.more}
						<li class="sc-more"><a class="focus-ring" href={direction.link}>{direction.more}</a></li>
					{/if}
				</ul>
			</section>
		{/each}
	</div>
	<div class="sc-ctas">
		<a class="home-cta focus-ring" href={showcases.link}><span class="home-cta-arrow i-lucide-arrow-right" aria-hidden="true"></span> {showcases.cta}</a>
		<a class="home-cta home-cta--quiet focus-ring" href={showcases.patternsLink}><span class="home-cta-arrow i-lucide-arrow-right" aria-hidden="true"></span> {showcases.patternsCta}</a>
		<p class="sc-patterns-desc">{showcases.patternsDesc}</p>
	</div>
</section>
