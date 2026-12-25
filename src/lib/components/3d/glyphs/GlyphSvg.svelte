<script lang="ts">
import type { GlyphLook } from '#lib/glyphs/glyph-look.ts';
import type { GlyphPose } from '#lib/glyphs/glyph-pose.ts';
import type { PlacedGlyph } from '#lib/glyphs/glyph-transition.ts';
import { glyphsBackToFront, svgPlacement } from '#lib/glyphs/svg-backend.ts';
import GlyphPaths from './GlyphPaths.svelte';

interface Props {
	/** One picture, or the glyphs of a stage: then each is a group that travels without being drawn again. */
	pose: GlyphPose | readonly PlacedGlyph[];
	/** The picture box, from `svgViewBox` for one glyph or the stage's own for several. */
	viewBox: string;
	/** How much each relevance shows; the standard look when absent. */
	look?: GlyphLook;
	/** Accessible name; the picture is decorative when absent (a card's own label names it). */
	label?: string;
	class?: string;
}

let { pose, viewBox, look, label, class: className }: Props = $props();

const glyphs = $derived('solids' in pose ? undefined : glyphsBackToFront(pose));
</script>

<!-- The SVG render backend: server-rendered for the first paint, redrawn per transition frame. -->
<svg {viewBox} class={className} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : 'true'}>
	{#if glyphs}
		{#each glyphs as glyph (glyph.key)}
			<g transform={svgPlacement(glyph.slot)}><GlyphPaths pose={glyph.pose} {look} /></g>
		{/each}
	{:else if 'solids' in pose}
		<GlyphPaths {pose} {look} />
	{/if}
</svg>

<style>
	svg {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
