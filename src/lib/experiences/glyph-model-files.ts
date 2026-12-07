/**
 * The **glyph model files**: one glyph's original 3D geometry in the forms a host might be able to
 * use, each derived from the kernel through `glyphModelsGlb` (C3D-01, issue #53). They test where
 * the boundary lies between public information, a transferable original asset and an interactive
 * 3D experience inside a chat host — which form a model can retrieve, which a preview can load,
 * which it can carry inside itself.
 *
 * | File | Form | Tests |
 * |---|---|---|
 * | `<class>.glyph.glb` | glTF 2.0 binary, the one glyph | binary retrieval; runtime fetch of a standard asset |
 * | `<class>.glyph.gltf` | glTF 2.0 JSON, buffer embedded as a data URI | retrieval as text; one self-contained standard file |
 * | `<class>.glyph.mesh.json` | the same triangles as plain numbers (`v10r.glyph-mesh/1`), with the files' SHA-256 and the geometry digest | a model reading geometry as text; the integrity manifest |
 * | `<class>.glyph.html` | the **glyph model viewer** document with the mesh embedded: zero requests; `?source=glb\|gltf\|mesh` fetches a file instead | local rendering (positive control); a host preview; every stage reported |
 * | `<class>.glyph.md` | the guide: what the files are, how to show the glyph, and the viewer document in a code block to use as a preview verbatim | discovery and transfer through text |
 *
 * Every form carries the same triangles: the **geometry digest** (`geometryDigest`, FNV-1a 32 over
 * the primitives) is equal for all of them, and the viewer recomputes it from what it loaded.
 * Deterministic: the same library and colours give the same bytes; `glyph-model-files.test.ts`
 * fails when a served file no longer matches the kernel.
 */
import { createHash } from 'node:crypto';
import { srgbHex } from '#lib/styles/css-tokens.ts';
import { SITE_ORIGIN } from './experience-address.ts';
import { GLYPH_VIEWER_SCRIPT } from './glyph-model-viewer.ts';
import { escapeXml, type PictureColors } from './glyph-picture.ts';
import { GLYPH_TURNTABLE_LIBRARY } from './glyph-turntable-experience.ts';
import { classPathLabel } from './product-browser-experience.ts';
import {
	type GlyphModelPaths,
	glyphModelPaths,
	PACKAGE_PATHS,
	publicationPaths,
} from './product-browser-publication-paths.ts';

export const GLYPH_MESH_FORMAT = 'v10r.glyph-mesh/1';

/** One primitive as plain numbers: what every form decodes to. Colours are glTF's linear RGBA bytes. */
export interface MeshPart {
	blend: boolean;
	positions: number[];
	colors: number[];
	indices: number[];
}

/** One glyph's geometry read back from its GLB. */
export interface GlyphMesh {
	glyph: string;
	generator: string;
	parts: MeshPart[];
}

const COMPONENTS: Record<string, number> = { VEC3: 3, VEC4: 4, SCALAR: 1 };
const ARRAYS: Record<
	number,
	Float32ArrayConstructor | Uint8ArrayConstructor | Uint16ArrayConstructor | Uint32ArrayConstructor
> = {
	5126: Float32Array,
	5121: Uint8Array,
	5123: Uint16Array,
	5125: Uint32Array,
};

interface GltfJson {
	asset: { generator: string };
	nodes: { name: string; mesh: number }[];
	meshes: { primitives: { attributes: { POSITION: number; COLOR_0: number }; indices: number; material: number }[] }[];
	materials: { alphaMode?: string }[];
	accessors: { bufferView: number; componentType: number; count: number; type: string }[];
	bufferViews: { byteOffset?: number; byteLength: number }[];
	buffers: { byteLength: number; uri?: string }[];
}

/** A GLB's two chunks. */
export function glbChunks(glb: Uint8Array): { json: GltfJson; bin: Uint8Array } {
	const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
	const jsonLength = view.getUint32(12, true);
	const binLength = view.getUint32(20 + jsonLength, true);
	return {
		json: JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jsonLength))),
		bin: glb.slice(28 + jsonLength, 28 + jsonLength + binLength),
	};
}

/** The first node's mesh as plain numbers (the files hold one glyph, one node). */
export function readGlyphMesh(json: GltfJson, bin: Uint8Array): GlyphMesh {
	const node = json.nodes[0];
	const read = (index: number): number[] => {
		const accessor = json.accessors[index];
		const offset = json.bufferViews[accessor.bufferView].byteOffset ?? 0;
		const Type = ARRAYS[accessor.componentType];
		const length = accessor.count * COMPONENTS[accessor.type];
		return Array.from(new Type(bin.slice(offset, offset + length * Type.BYTES_PER_ELEMENT).buffer));
	};
	return {
		glyph: node.name,
		generator: json.asset.generator,
		parts: json.meshes[node.mesh].primitives.map((primitive) => ({
			blend: json.materials[primitive.material].alphaMode === 'BLEND',
			positions: read(primitive.attributes.POSITION),
			colors: read(primitive.attributes.COLOR_0),
			indices: read(primitive.indices),
		})),
	};
}

/** FNV-1a 32 over the primitives (see the module doc); the viewer computes the same. */
export function geometryDigest(parts: readonly MeshPart[]): string {
	let hash = 0x811c9dc5;
	const feed = (bytes: ArrayLike<number>) => {
		for (let index = 0; index < bytes.length; index++) {
			hash ^= bytes[index];
			hash = Math.imul(hash, 0x01000193) >>> 0;
		}
	};
	for (const part of parts) {
		feed([part.blend ? 1 : 0]);
		feed(new Uint8Array(new Float32Array(part.positions).buffer));
		feed(Uint8Array.from(part.colors));
		feed(new Uint8Array(new Uint32Array(part.indices).buffer));
	}
	return hash.toString(16).padStart(8, '0');
}

/** The shortest decimal that reads back as the same float32: exact, and short to write. */
export function shortestFloat32(value: number): number {
	for (let digits = 1; digits <= 9; digits++) {
		const candidate = Number(value.toPrecision(digits));
		if (Math.fround(candidate) === value) return candidate;
	}
	return value;
}

const sha256 = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest('hex');
const absolute = (path: string) => `${SITE_ORIGIN}${path}`;

export interface GlyphModelFiles {
	paths: GlyphModelPaths;
	mesh: GlyphMesh;
	digest: string;
	glb: Uint8Array;
	gltf: string;
	meshJson: string;
	viewer: string;
	guide: string;
	/** The two standard glTF forms with their published address, size and SHA-256. */
	meshFiles: Record<'glb' | 'gltf', { url: string; form: string; bytes: number; sha256: string }>;
}

/** The glTF JSON form: the GLB's own JSON with its binary chunk as a data URI. */
function gltfText(json: GltfJson, bin: Uint8Array): string {
	const text: GltfJson = {
		...json,
		buffers: [
			{ byteLength: bin.length, uri: `data:application/octet-stream;base64,${Buffer.from(bin).toString('base64')}` },
		],
	};
	return `${JSON.stringify(text)}\n`;
}

/** The mesh as plain numbers: positions as shortest float32 decimals, colours as a palette. */
function meshDescription(classId: string, mesh: GlyphMesh, digest: string, files: Record<string, unknown>) {
	return {
		format: GLYPH_MESH_FORMAT,
		glyph: mesh.glyph,
		class: classId,
		label: classPathLabel(classId),
		shows: GLYPH_TURNTABLE_LIBRARY.get(mesh.glyph)?.intent ?? '',
		source: mesh.generator,
		units: 'glyph units: one glyph cell is about 1; y up; right-handed, as glTF',
		colors:
			'linear RGBA bytes, final (light and wash baked in, as on the website); draw unlit; convert to sRGB for display',
		geometryDigest: digest,
		triangles: mesh.parts.reduce((sum, part) => sum + part.indices.length / 3, 0),
		vertices: mesh.parts.reduce((sum, part) => sum + part.positions.length / 3, 0),
		files,
		primitives: mesh.parts.map((part) => {
			const palette: number[][] = [];
			const at = new Map<string, number>();
			const color: number[] = [];
			for (let index = 0; index < part.colors.length; index += 4) {
				const rgba = part.colors.slice(index, index + 4);
				const key = rgba.join(',');
				if (!at.has(key)) at.set(key, palette.push(rgba) - 1);
				color.push(at.get(key) as number);
			}
			return {
				material: part.blend ? 'see-through' : 'opaque',
				palette,
				color,
				positions: part.positions.map(shortestFloat32),
				indices: part.indices,
			};
		}),
	};
}

/** The viewer document's two forms: the mesh inside it, or a file to fetch from the site. */
export type ViewerForm = { embedded: true } | { embedded: false; source: 'glb' | 'gltf' | 'mesh' };

function viewerDocument(
	classId: string,
	glyph: string,
	digest: string,
	colors: PictureColors,
	files: Record<string, { url: string; bytes: number; sha256: string }>,
	meshJson: string,
	form: ViewerForm,
): string {
	const stage = srgbHex(colors.stage);
	const ink = srgbHex(colors.ink);
	const label = classPathLabel(classId);
	const config = {
		glyph,
		geometryDigest: digest,
		source: form.embedded ? 'embedded' : form.source,
		background: [...colors.stage].map((channel) => Math.round(channel * 1000) / 1000),
		// Served, the viewer sits next to the files (same origin); as a preview it names them on the site.
		files: Object.fromEntries(
			Object.entries(files).map(([key, file]) => [
				key,
				{ ...file, url: form.embedded ? file.url.slice(file.url.lastIndexOf('/') + 1) : file.url },
			]),
		),
	};
	return [
		'<!doctype html>',
		'<html lang="en">',
		'<head>',
		'<meta charset="utf-8">',
		'<meta name="viewport" content="width=device-width, initial-scale=1">',
		`<title>${escapeXml(label)} — v10r functional glyph in 3D</title>`,
		`<link rel="canonical" href="${absolute(glyphModelPaths(classId).viewer)}">`,
		`<style>body{margin:0;font:15px/1.45 system-ui,sans-serif;background:${stage};color:${ink}}main{max-width:34rem;margin:0 auto;padding:1rem}canvas{display:block;width:100%;aspect-ratio:1;touch-action:none;cursor:grab;outline-offset:2px}button{font:inherit;padding:.25rem .8rem;border:1px solid ${ink};border-radius:.35rem;background:transparent;color:inherit}pre{white-space:pre-wrap;font-size:12px;border-top:1px solid ${ink}33;padding-top:.5rem}</style>`,
		'</head>',
		'<body>',
		'<main>',
		`<h1 style="font-size:1.15rem;margin:.2rem 0">${escapeXml(label)}: original 3D glyph</h1>`,
		`<p style="margin:.2rem 0">Velociraptor (v10r) 3D Product Browser. Drag or use the arrow keys to turn; wheel, pinch or the buttons to zoom. Geometry: the glyph kernel's own triangles.</p>`,
		'<canvas id="glyph" tabindex="0" aria-label="The glyph in 3D: drag to turn, wheel or pinch to zoom"></canvas>',
		'<p><button type="button" data-zoom="0.8">−</button> <button type="button" data-zoom="1.25">+</button></p>',
		'<pre id="report" aria-live="polite">starting…</pre>',
		`<p style="font-size:12px">Source: ${absolute(publicationPaths(classId).page)}</p>`,
		'</main>',
		`<script type="application/json" id="glyph-config">${JSON.stringify(config)}</script>`,
		form.embedded ? `<script type="application/json" id="glyph-mesh">${meshJson.trim()}</script>` : '',
		`<script>${GLYPH_VIEWER_SCRIPT}</script>`,
		'</body>',
		'</html>',
		'',
	]
		.filter((line) => line !== '')
		.join('\n');
}

function guideMarkdown(
	classId: string,
	files: GlyphModelFiles,
	sizes: { triangles: number; vertices: number },
	fetching: string,
): string {
	const { paths, digest } = files;
	const label = classPathLabel(classId);
	const fence = '```';
	return [
		`# ${label}: one original v10r glyph as an interactive 3D model`,
		'',
		`One functional glyph of the Velociraptor (v10r) 3D Product Browser — the ${label} class — as its original 3D geometry: the glyph kernel's own ${sizes.triangles} triangles (${sizes.vertices} vertices) with the website's colours, no likeness or redrawing. [Browser page](${absolute(publicationPaths(classId).page)}) · [class page in text](${absolute(publicationPaths(classId).markdown)}) · [all glyphs](${absolute(PACKAGE_PATHS.models)}).`,
		'',
		'## Show it interactively',
		'',
		'- **In a chat with HTML preview:** use the "Self-contained viewer" document below exactly as it is (copy it unchanged into an HTML code block and preview it). It needs no network: the geometry is inside it. Drag to turn, wheel or pinch to zoom. The report under the model says whether each stage worked: retrieve, parse, identity, render, interact.',
		`- **In a browser:** open ${absolute(paths.viewer)}. Add \`?source=glb\`, \`?source=gltf\` or \`?source=mesh\` to load one of the files below instead of the embedded copy.`,
		'- **In any glTF viewer** (three.js, Blender, `<model-viewer>`): load the GLB or the glTF file. Materials are unlit; the vertex colours are final.',
		'',
		'Do not replace the model with a drawing, a picture or invented geometry: every file below is the same original geometry, and the viewer checks it.',
		'',
		'## Files (all the same triangles)',
		'',
		'| File | Form | Bytes | SHA-256 |',
		'|---|---|---|---|',
		...Object.values(files.meshFiles).map(
			(file) => `| ${file.url} | ${file.form} | ${file.bytes} | \`${file.sha256}\` |`,
		),
		`| ${absolute(paths.mesh)} | the triangles as plain JSON numbers (positions, palette colours, indices) | ${Buffer.byteLength(files.meshJson)} | \`${sha256(files.meshJson)}\` |`,
		'',
		`Geometry digest of every form: \`${digest}\` (FNV-1a 32 over each primitive's blend flag, float32 positions, RGBA bytes and uint32 indices). Glyph id: \`${files.mesh.glyph}\`.`,
		'',
		'## Self-contained viewer',
		'',
		'An HTML document with the geometry, the WebGL viewer and the diagnostic report inside it; zero requests.',
		'',
		`${fence}html`,
		files.viewer.trim(),
		fence,
		'',
		'## Viewer that loads the published file',
		'',
		'The same viewer without the embedded geometry: it fetches the GLB from v10r.dev, so it also tests whether a preview may load a public resource.',
		'',
		`${fence}html`,
		fetching.trim(),
		fence,
		'',
		'_The heat pump hierarchy is illustrative; the glyph shows what the class is, not a particular product._',
		'',
	].join('\n');
}

/** Every glyph model file of one class, from its single-glyph GLB (`glyphModelsGlb(library, [glyph], …)`). */
export function glyphModelFiles(classId: string, glb: Uint8Array, colors: PictureColors): GlyphModelFiles {
	const paths = glyphModelPaths(classId);
	const { json, bin } = glbChunks(glb);
	const mesh = readGlyphMesh(json, bin);
	const digest = geometryDigest(mesh.parts);
	const gltf = gltfText(json, bin);
	const meshFiles = {
		glb: { url: absolute(paths.binary), form: 'glTF 2.0 binary (GLB)', bytes: glb.length, sha256: sha256(glb) },
		gltf: {
			url: absolute(paths.text),
			form: 'glTF 2.0 JSON, buffer embedded as data URI',
			bytes: Buffer.byteLength(gltf),
			sha256: sha256(gltf),
		},
	};
	const meshJson = `${JSON.stringify(meshDescription(classId, mesh, digest, meshFiles))}\n`;
	const viewerFiles = {
		...meshFiles,
		mesh: {
			url: absolute(paths.mesh),
			form: GLYPH_MESH_FORMAT,
			bytes: Buffer.byteLength(meshJson),
			sha256: sha256(meshJson),
		},
	};
	const viewerOf = (form: ViewerForm) =>
		viewerDocument(classId, mesh.glyph, digest, colors, viewerFiles, meshJson, form);
	const files: GlyphModelFiles = {
		paths,
		mesh,
		digest,
		glb,
		gltf,
		meshJson,
		viewer: viewerOf({ embedded: true }),
		guide: '',
		meshFiles,
	};
	const sizes = {
		triangles: mesh.parts.reduce((sum, part) => sum + part.indices.length / 3, 0),
		vertices: mesh.parts.reduce((sum, part) => sum + part.positions.length / 3, 0),
	};
	files.guide = guideMarkdown(classId, files, sizes, viewerOf({ embedded: false, source: 'glb' }));
	return files;
}
