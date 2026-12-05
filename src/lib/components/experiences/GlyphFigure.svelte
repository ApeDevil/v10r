<script lang="ts">
/**
 * One functional glyph, turned about its vertical axis and drawn at a size, with the glyph
 * kernel's SVG backend, its fills naming the glyph design tokens exactly as the 3D section's
 * `GlyphSvg` does (`glyph-picture.ts` keeps the two in step; a feature directory may not import
 * another's components). The website's picture for E1 and E4. Detail follows the Visual
 * Standard's size rule, so a small glyph drops its refinements.
 */
import { SHADE_TOKEN, TONE_TOKEN } from '#lib/experiences/glyph-picture.ts';
import { drawGlyph } from '#lib/experiences/glyph-turntable-picture.ts';
import { detailAt } from '#lib/glyphs/glyph-detail.ts';
import { type GlyphSvgPath, svgFill } from '#lib/glyphs/svg-backend.ts';

interface Props {
	glyph: string;
	/** Degrees about the vertical axis; 0 is the standard isometric view. */
	yaw?: number;
	/** The side the glyph is shown at, in CSS pixels. */
	size?: number;
	/** Accessible name of the picture. */
	label: string;
}

let { glyph, yaw = 0, size = 240, label }: Props = $props();

const drawing = $derived(drawGlyph(glyph, detailAt(size), yaw));
const fill = (path: GlyphSvgPath) =>
	svgFill(path, (tone) => `var(${TONE_TOKEN(tone)})`, `var(${SHADE_TOKEN})`, 'var(--glyph-wash)');
</script>

<figure class="glyph-figure" style:--figure-size={`${size}px`} data-testid="glyph-figure" data-glyph={glyph} data-yaw={yaw}>
	<svg viewBox={drawing.viewBox} role="img" aria-label={label}>
		{#each drawing.paths as path, index (index)}
			<path d={path.d} fill-opacity={path.opacity < 1 ? path.opacity : undefined} style:fill={fill(path)} />
		{/each}
	</svg>
</figure>

<style>
	.glyph-figure {
		width: min(100%, var(--figure-size));
		aspect-ratio: 1;
		margin: 0;
		border-radius: var(--radius-md);
		background: var(--color-subtle);
	}

	svg {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
