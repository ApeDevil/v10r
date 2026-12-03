<script lang="ts">
import type { GlyphPose } from '#lib/glyphs/glyph-pose.ts';
import { svgPaths } from '#lib/glyphs/svg-backend.ts';
import { GLYPH_SHADE_TOKEN, GLYPH_TONE_TOKENS } from './glyph-tone-tokens.ts';

interface Props {
	pose: GlyphPose;
	/** The picture box, from `svgViewBox` for one glyph or the stage's own for several. */
	viewBox: string;
	/** Accessible name; the picture is decorative when absent (a card's own label names it). */
	label?: string;
	class?: string;
}

let { pose, viewBox, label, class: className }: Props = $props();

const paths = $derived(svgPaths(pose));
</script>

<!-- The SVG render backend: server-rendered for the first paint, redrawn per transition frame. -->
<svg {viewBox} class={className} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : 'true'}>
	{#each paths as path, index (index)}
		<path
			d={path.d}
			data-feature={path.feature}
			style:fill="color-mix(in srgb, var(--{GLYPH_TONE_TOKENS[path.tone]}) {path.light}%, var(--{GLYPH_SHADE_TOKEN}))"
		/>
	{/each}
</svg>

<style>
	svg {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
