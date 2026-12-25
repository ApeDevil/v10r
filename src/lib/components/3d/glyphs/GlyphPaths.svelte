<script lang="ts">
import type { GlyphLook } from '#lib/glyphs/glyph-look.ts';
import type { GlyphPose } from '#lib/glyphs/glyph-pose.ts';
import { type GlyphSvgPath, svgFill, svgPicture } from '#lib/glyphs/svg-backend.ts';
import { GLYPH_SHADE_TOKEN, GLYPH_TONE_TOKENS, GLYPH_WASH_TOKEN } from './glyph-tone-tokens.ts';

let { pose, look }: { pose: GlyphPose; look?: GlyphLook } = $props();

const drawn = svgPicture();
const paths = $derived(drawn(pose, look));

const fill = (path: GlyphSvgPath) =>
	svgFill(
		path,
		(tone) => `var(--${GLYPH_TONE_TOKENS[tone]})`,
		`var(--${GLYPH_SHADE_TOKEN})`,
		`var(--${GLYPH_WASH_TOKEN})`,
	);
</script>

<!-- Keyed by what each path is, with `fill` as an attribute: a moving shape then keeps its element and
     its colour, and the browser recomputes neither. -->
{#each paths as path (path.key)}
	<path
		d={path.d}
		data-feature={path.feature}
		data-detail={path.detail ? '' : undefined}
		fill-opacity={path.opacity < 1 ? path.opacity : undefined}
		fill={fill(path)}
	/>
{/each}
