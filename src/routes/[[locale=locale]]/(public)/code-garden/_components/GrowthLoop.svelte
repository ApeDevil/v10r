<script lang="ts">
import type { GardenCopy } from '../page-copy.ts';

let { copy }: { copy: GardenCopy } = $props();
</script>

<div class="growth-loop">
	<svg viewBox="0 0 600 150" aria-hidden="true" focusable="false">
		<g class="faint">
			<path d="M20 104H580" />
			<path d="M452 104V30M488 104V30M524 104V30M560 104V30M444 48H568M444 76H568" />
		</g>
		<g class="ink">
			<path d="M72 18h42l14 14v50H72zM114 18v14h14" />
			<path d="M82 42h34M82 54h34M82 66h20" />
			<path d="M100 104v14" class="dashed" />
		</g>
		<ellipse class="tone-fill" cx="100" cy="123" rx="8" ry="5" />
		<g class="tone">
			<path d="M300 104C300 76 307 58 300 26M300 74C282 68 274 58 270 46M300 58C318 54 326 44 332 32" />
			<path d="M506 104C506 80 512 62 506 34M506 78C490 74 482 66 478 56M506 62C522 58 530 48 536 40" />
			<path d="M300 104C298 114 288 118 282 126M300 104C302 114 312 118 318 126" class="thin" />
		</g>
		<g class="tone-fill">
			<ellipse cx="300" cy="22" rx="12" ry="6" transform="rotate(-24 300 22)" />
			<ellipse cx="267" cy="42" rx="10" ry="5" transform="rotate(40 267 42)" />
			<ellipse cx="336" cy="28" rx="10" ry="5" transform="rotate(-40 336 28)" />
			<ellipse cx="506" cy="30" rx="12" ry="6" transform="rotate(-24 506 30)" />
			<ellipse cx="475" cy="52" rx="10" ry="5" transform="rotate(40 475 52)" />
			<ellipse cx="540" cy="36" rx="10" ry="5" transform="rotate(-40 540 36)" />
		</g>
		<path class="tone strong" d="M556 14l7 7 13-15" />
		<g class="ink">
			<path d="M156 60h66m-8-6 8 6-8 6M362 60h56m-8-6 8 6-8 6" />
			<path d="M506 112C506 152 112 152 104 138" class="dashed" />
			<path d="M102 147v-10h10" />
		</g>
	</svg>
	<ol>
		<li>{copy.leadIntention}</li>
		<li>{copy.leadGrowth}</li>
		<li>{copy.leadGates}</li>
	</ol>
	<p class="lead-note"><span aria-hidden="true">↻</span> {copy.cycleReturn}</p>
</div>
