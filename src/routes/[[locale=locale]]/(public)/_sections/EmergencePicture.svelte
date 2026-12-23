<script lang="ts">
import { DISCIPLINE_HREFS } from '#lib/nav/disciplines.ts';
import DisciplinePreview from './DisciplinePreview.svelte';
import {
	EMERGENCE_LIMIT_Y,
	EMERGENCE_VIEW,
	type EmergencePicture,
	plateBox,
	stillStrokes,
} from './emergence-narrative.ts';

let { picture, label }: { picture: EmergencePicture; label: string } = $props();

const percent = (value: number, of: number) => `${Math.round((value / of) * 10000) / 100}%`;
const strokes = stillStrokes(picture);
</script>

<div class="em-picture" role="img" aria-label={label} data-emergence-picture>
	<svg class="em-net" viewBox="0 0 {EMERGENCE_VIEW.width} {EMERGENCE_VIEW.height}" aria-hidden="true" focusable="false">
		{#if picture.limit > 0}
			<line class="em-limit" x1="8" y1={EMERGENCE_LIMIT_Y} x2={EMERGENCE_VIEW.width - 8} y2={EMERGENCE_LIMIT_Y} />
		{/if}
		{#each strokes.edges as edge}<path class={edge.look} d={edge.d} />{/each}
		{#each strokes.dots as dot}<path class="em-dots em-dots-{dot.tone}" d={dot.d} />{/each}
	</svg>
	{#if picture.plates > 0}
		<div class="em-plates" data-emergence-plates>
			{#each DISCIPLINE_HREFS as href}
				{@const box = plateBox(href)}
				<div
					class="em-plate"
					style="left: {percent(box.x, EMERGENCE_VIEW.width)}; top: {percent(box.y, EMERGENCE_VIEW.height)}; width: {percent(box.width, EMERGENCE_VIEW.width)}"
				>
					<DisciplinePreview {href} />
				</div>
			{/each}
		</div>
	{/if}
</div>
