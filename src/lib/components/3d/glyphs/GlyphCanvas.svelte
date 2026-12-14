<script lang="ts">
import {
	BufferAttribute,
	BufferGeometry,
	Color,
	DynamicDrawUsage,
	Mesh,
	MeshBasicMaterial,
	OrthographicCamera,
	Scene,
	SRGBColorSpace,
	WebGLRenderer,
} from 'three';
import { GLYPH_TONES, type GlyphTone } from '#lib/glyphs/glyph-definition.ts';
import { GLYPH_LOOK, type GlyphLook } from '#lib/glyphs/glyph-look.ts';
import type { GlyphPose } from '#lib/glyphs/glyph-pose.ts';
import { type GlyphVertices, glyphVertices } from '#lib/glyphs/glyph-vertices.ts';
import { SVG_UNITS } from '#lib/glyphs/svg-backend.ts';
import { addUploadRanges, type UploadTarget } from '#lib/glyphs/upload-ranges.ts';
import type { Vec3 } from '#lib/schemas/product-composition.ts';
import { themeColors } from '../composition/theme-colors.svelte.ts';
import { resolveCssColor } from '../css-color.ts';
import {
	GLYPH_SHADE_TOKEN,
	GLYPH_TONE_TOKENS,
	GLYPH_WASH_TOKEN,
	type GlyphSurface,
	surfaceToken,
} from './glyph-tone-tokens.ts';

/** What the canvas is doing, for the owner to show or to fall back on. */
export type GlyphCanvasStatus = 'drawing' | 'unavailable' | 'context-lost';

interface Props {
	pose: GlyphPose;
	/** The same picture box the SVG backend draws in, so the two line up exactly. */
	viewBox: string;
	/** How much each relevance shows; the standard look when absent. */
	look?: GlyphLook;
	/** A fixed surface the glyphs stand on, when it is not the page's own. */
	surface?: GlyphSurface;
	/** Turn of the view about the vertical axis, in radians: what a depth buffer adds over SVG. */
	turn?: number;
	label: string;
	/** Device pixels per CSS pixel are capped here; 1.5 is the phone ceiling, 2 the desktop one. */
	maxPixelRatio?: number;
	onstatus?: (status: GlyphCanvasStatus) => void;
	/** Triangles and draw calls of the last frame, and the geometries the renderer holds. */
	onframe?: (frame: { triangles: number; drawCalls: number; buffers: number }) => void;
	class?: string;
}

let {
	pose,
	viewBox,
	look = GLYPH_LOOK,
	surface,
	turn = 0,
	label,
	maxPixelRatio = 2,
	onstatus,
	onframe,
	class: className,
}: Props = $props();

let canvas = $state<HTMLCanvasElement>();
/** Bumped when the context comes back, so everything GPU-side is built again. */
let generation = $state(0);
const size = $state({ width: 1, height: 1 });

/** Picture units → the orthographic camera's own: an isometric view foreshortens each axis by √(2/3). */
const CAMERA_UNITS = Math.sqrt(2 / 3) / SVG_UNITS;
const CAMERA_DISTANCE = 20;
/** The most device pixels the canvas ever asks for: beyond it a phone pays in heat, not in sharpness. */
const MAX_CANVAS_PIXELS = 2_400_000;

const resolved = themeColors([...Object.values(GLYPH_TONE_TOKENS), GLYPH_SHADE_TOKEN, GLYPH_WASH_TOKEN]);
const hexChannels = (hex: string): Vec3 =>
	[1, 3, 5].map((at) => (Number.parseInt(hex.slice(at, at + 2), 16) || 0) / 255) as Vec3;
/** A token's colour: the page's own, or on a fixed surface whatever that surface's own token resolves to. */
const channels = (token: string): Vec3 => {
	const own = resolved[token] ?? '';
	const stated = surface ? surfaceToken(token, surface) : token;
	return hexChannels(stated === token ? own : resolveCssColor(stated, own));
};

$effect(() => {
	void generation;
	if (!canvas) return;
	const element = canvas;
	let renderer: WebGLRenderer;
	try {
		renderer = new WebGLRenderer({ canvas: element, antialias: true, alpha: true, powerPreference: 'low-power' });
	} catch {
		onstatus?.('unavailable');
		return;
	}
	const scene = new Scene();
	const camera = new OrthographicCamera();
	const geometry = new BufferGeometry();
	// Solid triangles write depth; see-through ones come after, back to front, and only test it.
	const materials = [
		new MeshBasicMaterial({ vertexColors: true }),
		new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }),
	];
	const mesh = new Mesh(geometry, materials);
	// One buffer holds every glyph on the stage; its bounds change every transition frame.
	mesh.frustumCulled = false;
	scene.add(mesh);
	const linear = new Color();
	/** Each frame is written here; the geometry keeps copies equal to what the GPU buffers hold. */
	let vertices: GlyphVertices | undefined;
	let frames = 0;

	const lost = (event: Event) => {
		// Without this the browser never restores the context.
		event.preventDefault();
		onstatus?.('context-lost');
	};
	const restored = () => generation++;
	element.addEventListener('webglcontextlost', lost);
	element.addEventListener('webglcontextrestored', restored);
	onstatus?.('drawing');

	// One frame per change of pose, picture box, turn, size or theme; nothing renders at rest.
	$effect(() => {
		const [minX, minY, width, height] = viewBox.split(' ').map(Number);
		camera.left = minX * CAMERA_UNITS;
		camera.right = (minX + width) * CAMERA_UNITS;
		camera.top = -minY * CAMERA_UNITS;
		camera.bottom = -(minY + height) * CAMERA_UNITS;
		camera.near = 0;
		camera.far = CAMERA_DISTANCE * 4;
		const reach = CAMERA_DISTANCE * Math.SQRT2;
		const heading = Math.PI / 4 + turn;
		camera.position.set(reach * Math.sin(heading), CAMERA_DISTANCE, reach * Math.cos(heading));
		camera.lookAt(0, 0, 0);
		camera.updateProjectionMatrix();

		const tones = Object.fromEntries(GLYPH_TONES.map((tone) => [tone, channels(GLYPH_TONE_TOKENS[tone])])) as Record<
			GlyphTone,
			Vec3
		>;
		const palette = { tones, shade: channels(GLYPH_SHADE_TOKEN), wash: channels(GLYPH_WASH_TOKEN) };
		const written = glyphVertices(pose, palette, look, vertices);
		// The kernel states sRGB; three wants vertex colours in its linear working space.
		for (let at = 0; at < written.triangles * 12; at += 4) {
			linear.setRGB(written.colors[at], written.colors[at + 1], written.colors[at + 2], SRGBColorSpace);
			written.colors[at] = linear.r;
			written.colors[at + 1] = linear.g;
			written.colors[at + 2] = linear.b;
		}
		if (written.positions !== vertices?.positions) {
			// Outgrown (or first frame): release the old GPU buffers, then hand over larger ones.
			geometry.dispose();
			for (const [name, array] of [
				['position', written.positions.slice()],
				['color', written.colors.slice()],
			] as const) {
				const attribute = new BufferAttribute(array, name === 'color' ? 4 : 3);
				attribute.setUsage(DynamicDrawUsage);
				geometry.setAttribute(name, attribute);
			}
		} else {
			addUploadRanges(geometry.attributes.position as UploadTarget, written.positions, written.triangles * 9);
			addUploadRanges(geometry.attributes.color as UploadTarget, written.colors, written.triangles * 12);
		}
		vertices = written;
		geometry.clearGroups();
		geometry.addGroup(0, written.solidTriangles * 3, 0);
		if (written.triangles > written.solidTriangles)
			geometry.addGroup(written.solidTriangles * 3, (written.triangles - written.solidTriangles) * 3, 1);

		const ratio = Math.min(
			window.devicePixelRatio,
			maxPixelRatio,
			Math.sqrt(MAX_CANVAS_PIXELS / (size.width * size.height)),
		);
		renderer.setPixelRatio(ratio);
		renderer.setSize(size.width, size.height, false);
		renderer.render(scene, camera);
		// For tests and the laboratory: proof that nothing is drawn at rest, and at what resolution.
		element.dataset.frames = String(++frames);
		element.dataset.pixelRatio = ratio.toFixed(2);
		element.dataset.buffers = String(renderer.info.memory.geometries);
		element.dataset.drawCalls = String(renderer.info.render.calls);
		onframe?.({
			triangles: written.triangles,
			drawCalls: renderer.info.render.calls,
			buffers: renderer.info.memory.geometries,
		});
	});

	return () => {
		element.removeEventListener('webglcontextlost', lost);
		element.removeEventListener('webglcontextrestored', restored);
		geometry.dispose();
		for (const material of materials) material.dispose();
		renderer.dispose();
	};
});

$effect(() => {
	if (!canvas) return;
	const observer = new ResizeObserver(([entry]) => {
		size.width = Math.max(1, Math.round(entry.contentRect.width));
		size.height = Math.max(1, Math.round(entry.contentRect.height));
	});
	observer.observe(canvas);
	return () => observer.disconnect();
});
</script>

<!-- The WebGL render backend: one context, one buffer, two draw calls at most, a frame only on change. -->
<canvas bind:this={canvas} class={className} role="img" aria-label={label}></canvas>

<style>
	canvas {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
