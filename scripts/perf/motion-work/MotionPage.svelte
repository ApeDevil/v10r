<script lang="ts">
import { flushSync } from 'svelte';
import GlyphSvg from '#lib/components/3d/glyphs/GlyphSvg.svelte';
import { FRAME_MARK } from '../frame-bottleneck/frame-trace.ts';
import type { MotionName } from './motion-page.ts';
import { type MovingPicture, pictureAt } from './moving-pictures.ts';

const query = new URLSearchParams(location.search);
if (query.has('dark')) document.documentElement.classList.add('dark');
const at = pictureAt((query.get('motion') ?? 'unfold') as MotionName, document.documentElement.clientWidth);

let picture = $state.raw<MovingPicture>(at(0));

function show(t: number) {
	const next = at(t);
	flushSync(() => (picture = next));
}

window.motionPage = {
	show,
	async play(pictures) {
		for (const way of [1, -1])
			for (let index = 1; index <= pictures; index++) {
				await new Promise(requestAnimationFrame);
				performance.mark(FRAME_MARK.moving);
				show(way === 1 ? index / pictures : 1 - index / pictures);
			}
	},
};
</script>

<div class="frame" style:aspect-ratio={picture.aspect}>
	<GlyphSvg pose={picture.pose as never} viewBox={picture.viewBox} />
</div>

<style>
	.frame {
		width: 100%;
	}
</style>
