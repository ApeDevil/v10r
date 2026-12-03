<script lang="ts">
import {
	BufferAttribute,
	BufferGeometry,
	Color,
	Mesh,
	MeshBasicMaterial,
	OrthographicCamera,
	Scene,
	SRGBColorSpace,
	WebGLRenderer,
} from 'three';
import { GLYPH_TONES, type GlyphTone } from '#lib/glyphs/glyph-definition.ts';
import type { GlyphPose } from '#lib/glyphs/glyph-pose.ts';
import { glyphVertices } from '#lib/glyphs/glyph-vertices.ts';
import { SVG_UNITS } from '#lib/glyphs/svg-backend.ts';
import type { Vec3 } from '#lib/schemas/product-composition.ts';
import { themeColors } from '../composition/theme-colors.svelte.ts';
import { GLYPH_SHADE_TOKEN, GLYPH_TONE_TOKENS } from './glyph-tone-tokens.ts';

/** What the canvas is doing, for the owner to show or to fall back on. */
export type GlyphCanvasStatus = 'drawing' | 'unavailable' | 'context-lost';

interface Props {
	pose: GlyphPose;
	/** The same picture box the SVG backend draws in, so the two line up exactly. */
	viewBox: string;
	/** Turn of the view about the vertical axis, in radians: what a depth buffer adds over SVG. */
	turn?: number;
	label: string;
	/** Device pixels per CSS pixel are capped here; 1.5 is the phone ceiling, 2 the desktop one. */
	maxPixelRatio?: number;
	onstatus?: (status: GlyphCanvasStatus) => void;
	/** Triangles and draw calls of the last frame. */
	onframe?: (frame: { triangles: number; drawCalls: number }) => void;
	class?: string;
}

let { pose, viewBox, turn = 0, label, maxPixelRatio = 2, onstatus, onframe, class: className }: Props = $props();

let canvas = $state<HTMLCanvasElement>();
/** Bumped when the context comes back, so everything GPU-side is built again. */
let generation = $state(0);
const size = $state({ width: 1, height: 1 });

/** Picture units → the orthographic camera's own: an isometric view foreshortens each axis by √(2/3). */
const CAMERA_UNITS = Math.sqrt(2 / 3) / SVG_UNITS;
const CAMERA_DISTANCE = 20;

const resolved = themeColors([...Object.values(GLYPH_TONE_TOKENS), GLYPH_SHADE_TOKEN]);
const channels = (token: string): Vec3 => {
	const hex = resolved[token] ?? '';
	return [1, 3, 5].map((at) => (Number.parseInt(hex.slice(at, at + 2), 16) || 0) / 255) as Vec3;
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
	const material = new MeshBasicMaterial({ vertexColors: true });
	const mesh = new Mesh(geometry, material);
	// One buffer holds every glyph on the stage; its bounds change every transition frame.
	mesh.frustumCulled = false;
	scene.add(mesh);
	const linear = new Color();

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
		const vertices = glyphVertices(pose, tones, channels(GLYPH_SHADE_TOKEN));
		// The kernel states sRGB; three wants vertex colours in its linear working space.
		for (let at = 0; at < vertices.colors.length; at += 3) {
			linear.setRGB(vertices.colors[at], vertices.colors[at + 1], vertices.colors[at + 2], SRGBColorSpace);
			vertices.colors.set([linear.r, linear.g, linear.b], at);
		}
		geometry.setAttribute('position', new BufferAttribute(vertices.positions, 3));
		geometry.setAttribute('color', new BufferAttribute(vertices.colors, 3));

		renderer.setPixelRatio(Math.min(window.devicePixelRatio, maxPixelRatio));
		renderer.setSize(size.width, size.height, false);
		renderer.render(scene, camera);
		onframe?.({ triangles: vertices.triangles, drawCalls: renderer.info.render.calls });
	});

	return () => {
		element.removeEventListener('webglcontextlost', lost);
		element.removeEventListener('webglcontextrestored', restored);
		geometry.dispose();
		material.dispose();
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

<!-- The WebGL render backend: one context, one buffer, one draw call, a frame only on change. -->
<canvas bind:this={canvas} class={className} role="img" aria-label={label}></canvas>

<style>
	canvas {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
