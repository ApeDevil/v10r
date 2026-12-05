/**
 * Glyphs as glTF 2.0: the kernel's resolved 3D geometry in the format any 3D host reads, so a
 * reader that can run a glTF viewer (three.js, `<model-viewer>`, Blender) turns the original
 * glyph instead of a likeness of it.
 *
 * The geometry is the WebGL backend's own: `glyphVertices` (pose → faces → triangles, look and
 * light applied), so every face carries the colour the website shows. That is why the material
 * is unlit (`KHR_materials_unlit`): the shading is baked into the vertex colours, as on the site,
 * and a viewer's lights must not shade it twice. See-through solids get their own primitive with
 * `alphaMode: BLEND`, drawn after the solid ones, as the website draws them.
 *
 * One binary (GLB) for every glyph: one node per glyph, named by its glyph id and laid out in a
 * row-major grid so a plain viewer shows the whole set; a reader that wants one glyph takes its
 * node and ignores the translation. Deterministic: the same library and colours give the same
 * bytes. Kernel coordinates are kept (y up, one glyph cell ≈ 1 unit, right-handed like glTF).
 */

import { GLYPH_TONES, type GlyphLibrary, type GlyphTone } from '#lib/glyphs/glyph-definition.ts';
import { atDetail } from '#lib/glyphs/glyph-detail.ts';
import { poseOf } from '#lib/glyphs/glyph-pose.ts';
import { type GlyphPalette, glyphVertices } from '#lib/glyphs/glyph-vertices.ts';
import type { Vec3 } from '#lib/schemas/product-composition.ts';
import type { PictureColors } from './glyph-picture.ts';

/** Grid spacing of the nodes, in glyph units. */
export const MODEL_SPACING = 2;

export interface GlyphModelNode {
	glyph: string;
	translation: Vec3;
	triangles: number;
}

/** The palette the WebGL backend would resolve, from a picture's plain colours. */
export function modelPalette(colors: PictureColors): GlyphPalette {
	return {
		tones: Object.fromEntries(GLYPH_TONES.map((tone) => [tone, [...colors.tone(tone)]])) as Record<GlyphTone, Vec3>,
		shade: [...colors.shade],
		wash: [...colors.stage],
	};
}

/** sRGB channel to linear: glTF vertex colours are linear. */
const linear = (channel: number) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);

interface Primitive {
	positions: number[];
	colors: number[];
	indices: number[];
	min: Vec3;
	max: Vec3;
}

/** Triangles as an indexed primitive: equal corners (place and colour) are stored once. */
function primitive(positions: Float32Array, colors: Float32Array, from: number, to: number): Primitive | undefined {
	if (to <= from) return undefined;
	const out: Primitive = {
		positions: [],
		colors: [],
		indices: [],
		min: [Infinity, Infinity, Infinity],
		max: [-Infinity, -Infinity, -Infinity],
	};
	const seen = new Map<string, number>();
	for (let vertex = from * 3; vertex < to * 3; vertex++) {
		const p = [positions[vertex * 3], positions[vertex * 3 + 1], positions[vertex * 3 + 2]].map(Math.fround);
		const c = [0, 1, 2].map((k) => Math.round(linear(colors[vertex * 4 + k]) * 255));
		c.push(Math.round(colors[vertex * 4 + 3] * 255));
		const key = `${p.join(',')}|${c.join(',')}`;
		let index = seen.get(key);
		if (index === undefined) {
			index = out.positions.length / 3;
			seen.set(key, index);
			out.positions.push(...p);
			out.colors.push(...c);
			for (let k = 0; k < 3; k++) {
				out.min[k] = Math.min(out.min[k], p[k]);
				out.max[k] = Math.max(out.max[k], p[k]);
			}
		}
		out.indices.push(index);
	}
	return out;
}

const pad4 = (length: number) => (4 - (length % 4)) % 4;

/** Every glyph of `library` named in `glyphs`, in that order, as one GLB. */
export function glyphModelsGlb(
	library: GlyphLibrary,
	glyphs: readonly string[],
	palette: GlyphPalette,
): { glb: Uint8Array; nodes: GlyphModelNode[] } {
	const columns = Math.ceil(Math.sqrt(glyphs.length));
	const chunks: Uint8Array[] = [];
	let byteLength = 0;
	const bufferViews: Record<string, unknown>[] = [];
	const accessors: Record<string, unknown>[] = [];
	const meshes: Record<string, unknown>[] = [];
	const gltfNodes: Record<string, unknown>[] = [];
	const nodes: GlyphModelNode[] = [];

	const view = (bytes: Uint8Array, target: number): number => {
		bufferViews.push({ buffer: 0, byteOffset: byteLength, byteLength: bytes.length, target });
		chunks.push(bytes);
		const padding = pad4(bytes.length);
		if (padding) chunks.push(new Uint8Array(padding));
		byteLength += bytes.length + padding;
		return bufferViews.length - 1;
	};
	const accessor = (entry: Record<string, unknown>) => accessors.push(entry) - 1;

	glyphs.forEach((glyph, order) => {
		const pose = atDetail(poseOf(library, glyph), 'full');
		const vertices = glyphVertices(pose, palette);
		const parts = [
			{ part: primitive(vertices.positions, vertices.colors, 0, vertices.solidTriangles), material: 0 },
			{
				part: primitive(vertices.positions, vertices.colors, vertices.solidTriangles, vertices.triangles),
				material: 1,
			},
		];
		const primitives = parts.flatMap(({ part, material }) => {
			if (!part) return [];
			const position = accessor({
				bufferView: view(new Uint8Array(new Float32Array(part.positions).buffer), 34962),
				componentType: 5126,
				count: part.positions.length / 3,
				type: 'VEC3',
				min: part.min,
				max: part.max,
			});
			const color = accessor({
				bufferView: view(new Uint8Array(part.colors), 34962),
				componentType: 5121,
				normalized: true,
				count: part.colors.length / 4,
				type: 'VEC4',
			});
			const wide = part.positions.length / 3 > 65535;
			const indexBytes = wide ? new Uint32Array(part.indices) : new Uint16Array(part.indices);
			const indices = accessor({
				bufferView: view(new Uint8Array(indexBytes.buffer), 34963),
				componentType: wide ? 5125 : 5123,
				count: part.indices.length,
				type: 'SCALAR',
			});
			return [{ attributes: { POSITION: position, COLOR_0: color }, indices, material }];
		});
		meshes.push({ name: glyph, primitives });
		const translation: Vec3 = [(order % columns) * MODEL_SPACING, 0, Math.floor(order / columns) * MODEL_SPACING];
		gltfNodes.push({ name: glyph, mesh: meshes.length - 1, translation });
		nodes.push({ glyph, translation, triangles: vertices.triangles });
	});

	const json = {
		asset: { version: '2.0', generator: 'v10r functional glyph kernel (glyph-models.ts)' },
		extensionsUsed: ['KHR_materials_unlit'],
		scene: 0,
		scenes: [{ name: 'v10r functional glyphs', nodes: gltfNodes.map((_, index) => index) }],
		nodes: gltfNodes,
		meshes,
		materials: [
			{
				name: 'glyph',
				pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1] },
				doubleSided: true,
				extensions: { KHR_materials_unlit: {} },
			},
			{
				name: 'glyph see-through',
				pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1] },
				alphaMode: 'BLEND',
				doubleSided: true,
				extensions: { KHR_materials_unlit: {} },
			},
		],
		accessors,
		bufferViews,
		buffers: [{ byteLength }],
	};
	const jsonBytes = new TextEncoder().encode(JSON.stringify(json));
	const jsonPadding = pad4(jsonBytes.length);
	const total = 12 + 8 + jsonBytes.length + jsonPadding + 8 + byteLength;
	const glb = new Uint8Array(total);
	const data = new DataView(glb.buffer);
	data.setUint32(0, 0x46546c67, true); // "glTF"
	data.setUint32(4, 2, true);
	data.setUint32(8, total, true);
	data.setUint32(12, jsonBytes.length + jsonPadding, true);
	data.setUint32(16, 0x4e4f534a, true); // "JSON"
	glb.set(jsonBytes, 20);
	glb.fill(0x20, 20 + jsonBytes.length, 20 + jsonBytes.length + jsonPadding);
	let at = 20 + jsonBytes.length + jsonPadding;
	data.setUint32(at, byteLength, true);
	data.setUint32(at + 4, 0x004e4942, true); // "BIN\0"
	at += 8;
	for (const chunk of chunks) {
		glb.set(chunk, at);
		at += chunk.length;
	}
	return { glb, nodes };
}
