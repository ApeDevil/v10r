<script lang="ts">
import { GLYPH_LOOK, type GlyphLook } from '#lib/glyphs/glyph-look.ts';
import type { GlyphPose } from '#lib/glyphs/glyph-pose.ts';
import { type GlyphSvgPath, svgFill, svgPaths } from '#lib/glyphs/svg-backend.ts';
import { GLYPH_SHADE_TOKEN, GLYPH_TONE_TOKENS, GLYPH_WASH_TOKEN } from './glyph-tone-tokens.ts';

interface Props {
	pose: GlyphPose;
	/** The picture box, from `svgViewBox` for one glyph or the stage's own for several. */
	viewBox: string;
	/** How much each relevance shows; the standard look when absent. */
	look?: GlyphLook;
	/** Accessible name; the picture is decorative when absent (a card's own label names it). */
	label?: string;
	class?: string;
}

let { pose, viewBox, look = GLYPH_LOOK, label, class: className }: Props = $props();

const paths = $derived(svgPaths(pose, look));

const fill = (path: GlyphSvgPath) =>
	svgFill(
		path,
		(tone) => `var(--${GLYPH_TONE_TOKENS[tone]})`,
		`var(--${GLYPH_SHADE_TOKEN})`,
		`var(--${GLYPH_WASH_TOKEN})`,
	);
</script>

<!-- The SVG render backend: server-rendered for the first paint, redrawn per transition frame.
     Keyed by what each path is, with `fill` as an attribute: a moving shape then keeps its element and
     its colour, and the browser recomputes neither. -->
<svg {viewBox} class={className} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : 'true'}>
	{#each paths as path (path.key)}
		<path
			d={path.d}
			data-feature={path.feature}
			data-detail={path.detail ? '' : undefined}
			fill-opacity={path.opacity < 1 ? path.opacity : undefined}
			fill={fill(path)}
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
