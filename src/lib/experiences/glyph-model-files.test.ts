import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { describe, expect, it } from 'vitest';
import { glyphLibrary } from '#lib/glyphs/glyph-definition.ts';
import { atDetail } from '#lib/glyphs/glyph-detail.ts';
import { poseOf } from '#lib/glyphs/glyph-pose.ts';
import { glyphVertices } from '#lib/glyphs/glyph-vertices.ts';
import { HEAT_PUMP_GLYPHS } from '#lib/showcases/3d/product-browser/heat-pump-glyphs.ts';
import { HEAT_PUMP_CLASSES } from '#lib/showcases/3d/product-browser/heat-pump-taxonomy.ts';
import { resolveColor, tokenBlock } from '#lib/styles/css-tokens.ts';
import { GLYPH_MESH_FORMAT, geometryDigest, glbChunks, glyphModelFiles, readGlyphMesh } from './glyph-model-files.ts';
import { GLYPH_VIEWER_SCRIPT } from './glyph-model-viewer.ts';
import { glyphModelsGlb, modelPalette } from './glyph-models.ts';
import { pictureColors } from './glyph-picture.ts';
import { PACKAGE_GLYPHS } from './product-browser-package.ts';
import { GLYPH_MODEL_CLASS } from './product-browser-publication-paths.ts';

const ROOT = join(__dirname, '../../..');
const served = (sitePath: string) => readFileSync(join(ROOT, 'static', sitePath));
const tokens = tokenBlock(readFileSync(join(ROOT, 'src/app.css'), 'utf8'), ':root');
const colors = pictureColors((token: string) => resolveColor(token, tokens), 'light');
const STALE = 'stale: run `bun run experiences:publication:build`';
const library = glyphLibrary(HEAT_PUMP_GLYPHS);
const palette = modelPalette(colors);
const glyph = HEAT_PUMP_CLASSES.find((entry) => entry.id === GLYPH_MODEL_CLASS)?.glyph ?? '';
const files = glyphModelFiles(GLYPH_MODEL_CLASS, glyphModelsGlb(library, [glyph], palette).glb, colors);

interface MeshFile {
	format: string;
	glyph: string;
	geometryDigest: string;
	triangles: number;
	primitives: { material: string; palette: number[][]; color: number[]; positions: number[]; indices: number[] }[];
}

describe('the glyph model files (C3D-01)', () => {
	it('serves every file exactly as the kernel derives it', () => {
		expect(Buffer.compare(served(files.paths.binary), Buffer.from(files.glb)), STALE).toBe(0);
		expect(served(files.paths.text).toString('utf8'), STALE).toBe(files.gltf);
		expect(served(files.paths.mesh).toString('utf8'), STALE).toBe(files.meshJson);
		expect(served(files.paths.viewer).toString('utf8'), STALE).toBe(files.viewer);
		expect(served(files.paths.guide).toString('utf8'), STALE).toBe(files.guide);
	});

	it('is the kernel glyph itself: the triangles of glyphVertices, the same node as in glyphs.glb', () => {
		const vertices = glyphVertices(atDetail(poseOf(library, glyph), 'full'), palette);
		const triangles = files.mesh.parts.reduce((sum, part) => sum + part.indices.length / 3, 0);
		expect(triangles).toBe(vertices.triangles);
		expect(files.mesh.glyph).toBe(glyph);
		// The full set's node for this glyph carries the same primitives (only the node's place differs).
		const all = glbChunks(glyphModelsGlb(library, PACKAGE_GLYPHS, palette).glb);
		const index = all.json.nodes.findIndex((node) => node.name === glyph);
		const one = readGlyphMesh({ ...all.json, nodes: [all.json.nodes[index]] }, all.bin);
		expect(geometryDigest(one.parts)).toBe(files.digest);
	});

	it('carries the same geometry in every form: GLB, glTF with data URI, plain mesh numbers', () => {
		const gltf = JSON.parse(files.gltf);
		const uri: string = gltf.buffers[0].uri;
		expect(uri.startsWith('data:application/octet-stream;base64,')).toBe(true);
		const bin = new Uint8Array(Buffer.from(uri.slice(uri.indexOf(',') + 1), 'base64'));
		expect(geometryDigest(readGlyphMesh(gltf, bin).parts)).toBe(files.digest);

		const mesh = JSON.parse(files.meshJson) as MeshFile;
		expect(mesh.format).toBe(GLYPH_MESH_FORMAT);
		expect(mesh.geometryDigest).toBe(files.digest);
		const parts = mesh.primitives.map((primitive) => ({
			blend: primitive.material === 'see-through',
			positions: primitive.positions,
			colors: primitive.color.flatMap((at) => primitive.palette[at]),
			indices: primitive.indices,
		}));
		expect(geometryDigest(parts)).toBe(files.digest);
	});

	it('reads in an independent glTF reader (three.js GLTFLoader) as one unlit node of the same size', async () => {
		// The glTF form's data URI goes through three's FileLoader (fetch), which reports ProgressEvents.
		globalThis.ProgressEvent ??= class extends Event {
			constructor(type: string, init?: { loaded?: number; total?: number }) {
				super(type);
				Object.assign(this, { loaded: init?.loaded ?? 0, total: init?.total ?? 0, lengthComputable: false });
			}
		} as unknown as typeof ProgressEvent;
		const loader = new GLTFLoader();
		const glb = Buffer.from(files.glb);
		for (const data of [glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.length), files.gltf]) {
			const gltf = await new Promise<{ scene: import('three').Object3D }>((resolve, reject) =>
				loader.parse(data as ArrayBuffer | string, '', resolve as never, reject),
			);
			let triangles = 0;
			const materials = new Set<string>();
			gltf.scene.traverse((object) => {
				const mesh = object as import('three').Mesh;
				if (!mesh.isMesh) return;
				triangles += (mesh.geometry.index?.count ?? 0) / 3;
				materials.add((mesh.material as import('three').Material).type);
			});
			expect(triangles).toBe(JSON.parse(files.meshJson).triangles);
			expect([...materials]).toEqual(['MeshBasicMaterial']);
		}
	});

	it('names the published SHA-256 of each file and carries the viewer verbatim in the guide', () => {
		expect(files.guide).toContain(files.viewer.trim());
		expect(files.guide).toContain(files.meshFiles.glb.sha256);
		expect(files.guide).toContain(`\`${files.digest}\``);
		expect(files.viewer).toContain(GLYPH_VIEWER_SCRIPT);
		expect(files.viewer).toContain('id="glyph-mesh"');
		expect(files.viewer).not.toMatch(/ src="|<link rel="stylesheet"/);
		// The guide's second viewer fetches the published GLB by its full address.
		expect(files.guide).toContain('"source":"glb"');
		expect(files.guide).toContain('"url":"https://www.v10r.dev/showcases/3d/product-browser/heat-pump.glyph.glb"');
	});
});
