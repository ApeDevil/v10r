<script lang="ts">
import { GLYPH_SHADE_TOKEN, GLYPH_TONE_TOKENS, GLYPH_WASH_TOKEN } from '#lib/components/3d/glyphs/glyph-tone-tokens.ts';
import { type GlyphSvgPath, svgFill } from '#lib/glyphs/svg-backend.ts';

let { paths, viewBox }: { paths: readonly GlyphSvgPath[]; viewBox: string } = $props();

const fill = (path: GlyphSvgPath) =>
	svgFill(
		path,
		(tone) => `var(--${GLYPH_TONE_TOKENS[tone]})`,
		`var(--${GLYPH_SHADE_TOKEN})`,
		`var(--${GLYPH_WASH_TOKEN})`,
	);
</script>

<!-- `GlyphSvg` with its paths worked out elsewhere. -->
<svg {viewBox} aria-hidden="true">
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
