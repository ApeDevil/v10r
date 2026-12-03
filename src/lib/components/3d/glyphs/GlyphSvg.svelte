<script lang="ts">
import type { GlyphPose } from '#lib/glyphs/glyph-pose.ts';
import { type GlyphSvgPath, svgPaths } from '#lib/glyphs/svg-backend.ts';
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

const token = (tone: GlyphSvgPath['tone']) => `var(--${GLYPH_TONE_TOKENS[tone]})`;
/** The tone, or mid-transition the tone part-way from the one it is leaving. */
const toneOf = (path: GlyphSvgPath) =>
	path.leaving
		? `color-mix(in srgb, ${token(path.leaving.tone)} ${path.leaving.percent}%, ${token(path.tone)})`
		: token(path.tone);
</script>

<!-- The SVG render backend: server-rendered for the first paint, redrawn per transition frame. -->
<svg {viewBox} class={className} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : 'true'}>
	{#each paths as path, index (index)}
		<path
			d={path.d}
			data-feature={path.feature}
			style:fill="color-mix(in srgb, {toneOf(path)} {path.light}%, var(--{GLYPH_SHADE_TOKEN}))"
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
