/**
 * The product browser's **experience package**: the whole browser in a few static files, for a
 * reader that should get the hierarchy, the original glyphs and the navigation in one or two
 * fetches instead of one page per class (Phase IV, connectionless). Everything is derived from
 * the canonical sources — the taxonomy, the experience contract, the glyph library and kernel,
 * the `app.css` tokens — and written at build time
 * (`scripts/experiences/build-product-browser-publication.ts`); nothing is drawn or written by hand.
 *
 * | File | What it carries | For a reader that… |
 * |---|---|---|
 * | `experience.json` (the **package description**) | classes, hierarchy, depiction, actions, addresses, every picture with its clickable regions, rendering facts | reads data |
 * | `experience.html` (the **package document**) | the same as a document: every state as a section with its original SVG glyph, links to move, and (with scripts) the glyph turned in 3D from the embedded glTF | reads text, or opens a page |
 * | `glyph-plate.png` / `.svg` (the **glyph plate**) | every class's glyph on one picture; the SVG links each glyph | can show one image |
 * | `glyphs.glb` (the **glyph models**) | every glyph's resolved 3D geometry, glTF 2.0 | runs a 3D viewer |
 *
 * The plate is what the brief calls a glyph atlas; "Atlas" already names the Ontology Atlas.
 */

import { createHash } from 'node:crypto';
import { GLYPH_VIEW_BOX } from '#lib/glyphs/svg-backend.ts';
import { classStage, type StageBox, type StageWidth } from '#lib/showcases/3d/product-browser/class-stage.ts';
import { classView } from '#lib/showcases/3d/product-browser/class-view.ts';
import { HEAT_PUMP_CLASSES } from '#lib/showcases/3d/product-browser/heat-pump-taxonomy.ts';
import { srgbHex } from '#lib/styles/css-tokens.ts';
import { SITE_ORIGIN } from './experience-address.ts';
import { geometryDigest, glbChunks, readGlyphMesh } from './glyph-model-files.ts';
import type { GlyphModelNode } from './glyph-models.ts';
import { escapeXml, type PictureColors, pathElement } from './glyph-picture.ts';
import { GLYPH_TURNTABLE_LIBRARY } from './glyph-turntable-experience.ts';
import { drawGlyph } from './glyph-turntable-picture.ts';
import { classPathLabel, PRODUCT_BROWSER_EXPERIENCE, productBrowserPath } from './product-browser-experience.ts';
import { drawStage } from './product-browser-picture.ts';
import {
	GLYPH_MODEL_CLASS,
	glyphModelPaths,
	PACKAGE_BROWSER_PATHS,
	PACKAGE_PATHS,
	PUBLICATION_INDEX_PATH,
	publicationPaths,
} from './product-browser-publication-paths.ts';

export const PACKAGE_FORMAT = 'v10r.experience-package/1';

const absolute = (path: string) => `${SITE_ORIGIN}${path}`;
const byId = new Map(HEAT_PUMP_CLASSES.map((entry) => [entry.id, entry]));
const parentOf = (id: string) => (id.includes('/') ? id.slice(0, id.lastIndexOf('/')) : '');
const childrenOf = (id: string) =>
	HEAT_PUMP_CLASSES.filter((entry) => parentOf(entry.id) === id).map((entry) => entry.id);
const intentOf = (glyph: string) => GLYPH_TURNTABLE_LIBRARY.get(glyph)?.intent ?? '';

/** The glyphs the hierarchy draws, each once, in hierarchy order: the models' node order. */
export const PACKAGE_GLYPHS: readonly string[] = [...new Set(HEAT_PUMP_CLASSES.map((entry) => entry.glyph))];

// ── Glyph plate ────────────────────────────────────────────────────────────────────────────────

export const PLATE_COLUMNS = 5;
export const PLATE_CELL = 240;
export const PLATE_LABEL = 56;
export const PLATE_WIDTH = PLATE_COLUMNS * PLATE_CELL;
export const PLATE_HEIGHT = Math.ceil(HEAT_PUMP_CLASSES.length / PLATE_COLUMNS) * (PLATE_CELL + PLATE_LABEL);

/** A rectangle in an image's pixels: left, top, width, height. */
export type PixelRegion = readonly [number, number, number, number];

/** Where each class sits on the plate, in plate pixels (glyph and label together). */
export function plateRegions(): Map<string, PixelRegion> {
	return new Map(
		HEAT_PUMP_CLASSES.map((entry, index) => [
			entry.id,
			[
				(index % PLATE_COLUMNS) * PLATE_CELL,
				Math.floor(index / PLATE_COLUMNS) * (PLATE_CELL + PLATE_LABEL),
				PLATE_CELL,
				PLATE_CELL + PLATE_LABEL,
			] as const,
		]),
	);
}

/** A same-named class says where it sits, so the plate tells `…/split/indoor-unit` from its namesakes. */
const plateCaption = (id: string): string | undefined => {
	const parent = parentOf(id);
	const label = byId.get(id)?.label ?? id;
	const namesakes = HEAT_PUMP_CLASSES.filter((entry) => entry.label === label).length;
	return namesakes > 1 ? `in ${byId.get(parent)?.label ?? parent}` : undefined;
};

/**
 * The plate as SVG: one cell per class (hierarchy order), its glyph drawn by the kernel's SVG
 * backend with plain colours, its name beneath. `linked` wraps each cell in a link to its page.
 */
export function plateSvg(colors: PictureColors, linked: boolean): string {
	const regions = plateRegions();
	const ink = srgbHex(colors.ink);
	const cells = HEAT_PUMP_CLASSES.map((entry) => {
		const [x, y] = regions.get(entry.id) ?? [0, 0];
		const paths = drawGlyph(entry.glyph, 'full', 0)
			.paths.map((path) => pathElement(path, colors.fill(path)))
			.join('');
		const caption = plateCaption(entry.id);
		const name = classPathLabel(entry.id);
		const cx = x + PLATE_CELL / 2;
		const body = [
			`<title>${escapeXml(name)}</title>`,
			`<svg x="${x}" y="${y}" width="${PLATE_CELL}" height="${PLATE_CELL}" viewBox="${GLYPH_VIEW_BOX}">${paths}</svg>`,
			`<text x="${cx}" y="${y + PLATE_CELL + 18}" text-anchor="middle" font-size="19">${escapeXml(entry.label)}</text>`,
			caption
				? `<text x="${cx}" y="${y + PLATE_CELL + 40}" text-anchor="middle" font-size="14" fill-opacity="0.7">${escapeXml(caption)}</text>`
				: '',
		].join('');
		const group = `<g id="${escapeXml(entry.id)}">${body}</g>`;
		return linked ? `<a href="${absolute(productBrowserPath(entry.id))}">${group}</a>` : group;
	}).join('');
	return [
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${PLATE_WIDTH} ${PLATE_HEIGHT}" width="${PLATE_WIDTH}" height="${PLATE_HEIGHT}" role="img" aria-label="Heat pump product classes as v10r functional glyphs">`,
		'<title>Heat pump product classes — v10r functional glyphs</title>',
		`<rect width="${PLATE_WIDTH}" height="${PLATE_HEIGHT}" fill="${srgbHex(colors.stage)}"/>`,
		`<g font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif" fill="${ink}">${cells}</g>`,
		'</svg>',
	].join('');
}

// ── Package description (experience.json) ─────────────────────────────────────────────────────

/** What the build measured: each published picture's pixel size, by site path. */
export type PictureSizes = ReadonlyMap<string, readonly [number, number]>;

/** A stage picture's clickable regions in its pixels: the shown kinds and the trail steps (the website's own boxes). */
function stageRegions(classId: string, size: readonly [number, number]) {
	const view = classView(HEAT_PUMP_CLASSES, classId);
	if (!view) return {};
	const drawn = drawStage({ classId }, 'wide', 960);
	const [width, height] = size;
	const pixels = (box: { left: number; top: number; width: number; height: number }): PixelRegion => [
		Math.round((box.left / 100) * width),
		Math.round((box.top / 100) * height),
		Math.round((box.width / 100) * width),
		Math.round((box.height / 100) * height),
	];
	const regions: Record<string, PixelRegion> = {};
	for (const [id, box] of drawn.stage.trail) regions[id] = pixels(box);
	if (view.unfolded || !view.current) for (const [id, box] of drawn.stage.shown) regions[id] = pixels(box);
	return regions;
}

/** The stage widths a package layout is published for: the website's `wide` and `narrow` stages. */
export const LAYOUT_WIDTHS: readonly StageWidth[] = ['wide', 'narrow'];

const percentBox = (box: StageBox) =>
	[box.left, box.top, box.width, box.height].map((value) => Math.round(value * 100) / 100);

/**
 * Where each glyph of a state stands, as the website lays it out (`classStage`): per width, the
 * stage's aspect (width / height) and every item with its glyph, its role (`trail` or `shown`),
 * its square glyph box and, for a shown class, its control's box (glyph and label), in percent of
 * the stage; `from` names the item it unfolds out of. A host places the models by these boxes.
 */
export function stageLayouts(classId: string) {
	const view = classView(HEAT_PUMP_CLASSES, classId);
	if (!view) return {};
	return Object.fromEntries(
		LAYOUT_WIDTHS.map((width) => {
			const stage = classStage(view, GLYPH_TURNTABLE_LIBRARY, width);
			return [
				width,
				{
					aspect: Math.round((stage.box[2] / stage.box[3]) * 10000) / 10000,
					items: stage.layout.items.map((item) => ({
						key: item.key,
						glyph: byId.get(item.key)?.glyph ?? '',
						role: stage.trail.has(item.key) && !stage.shown.has(item.key) ? 'trail' : 'shown',
						box: percentBox(stage.glyphs.get(item.key) as StageBox),
						...(stage.shown.has(item.key) ? { label: percentBox(stage.shown.get(item.key) as StageBox) } : {}),
						...(item.emerges ? { from: item.emerges.from } : {}),
					})),
				},
			];
		}),
	);
}

function picture(path: string, sizes: PictureSizes, alt: string) {
	const size = sizes.get(path) ?? [0, 0];
	return { url: absolute(path), width: size[0], height: size[1], alt };
}

/** The glyph models as built: the GLB and its nodes (`glyphModelsGlb`). */
export interface PackageModels {
	glb: Uint8Array;
	nodes: readonly GlyphModelNode[];
}

/** Each glyph's geometry digest in the package's GLB, by glyph id (as `geometryDigest`). */
export function modelDigests(glb: Uint8Array): Map<string, string> {
	const { json, bin } = glbChunks(glb);
	return new Map(
		json.nodes.map((node) => [node.name, geometryDigest(readGlyphMesh({ ...json, nodes: [node] }, bin).parts)]),
	);
}

export function packageDescription(sizes: PictureSizes, built: PackageModels) {
	const contract = PRODUCT_BROWSER_EXPERIENCE;
	const plate = plateRegions();
	const models = built.nodes;
	const digests = modelDigests(built.glb);
	const nodeOf = new Map(models.map((node) => [node.glyph, node]));
	const state = (classId: string) => {
		const paths = publicationPaths(classId);
		const stage = sizes.get(paths.stagePicture) ?? [0, 0];
		return {
			page: absolute(paths.page),
			markdown: absolute(paths.markdown),
			stagePicture: {
				...picture(paths.stagePicture, sizes, ''),
				regions: stageRegions(classId, stage),
			},
			layout: stageLayouts(classId),
		};
	};
	const entry = classView(HEAT_PUMP_CLASSES, '');
	return {
		format: PACKAGE_FORMAT,
		experience: {
			id: contract.id,
			version: contract.version,
			title: contract.title,
			summary: contract.summary,
			caveat: contract.snapshot({ classId: '' }).caveat,
			publisher: 'Velociraptor (v10r), https://www.v10r.dev',
			website: absolute(productBrowserPath('')),
		},
		howToUse: [
			'This file is complete: every class, its glyph pictures and every move are here; no other request is needed to build a browser.',
			'State = one class id (or "" for the entry). Moves: open a child (unfold), up (parent), any trail step. Same moves as the actions below and the website links.',
			'Show the original pictures: the glyph plate (one image, crop by plateRegion) or each class glyphPicture, or a stage picture with its regions as click targets. Do not draw substitutes.',
			'Interactive 3D: load models.url (glTF 2.0 binary); each glyph is the node named by the class "glyph"; materials are unlit, vertex colours are final. Each state\'s layout places the glyphs as the website does; models.browser is a ready interactive 3D browser.',
			'Continue on the website: open the class "page" address; it shows the same state.',
		],
		actions: contract.actions.map(({ name, description, inputSchema, readOnly }) => ({
			name,
			description,
			inputSchema,
			readOnly,
		})),
		addresses: {
			page: `${absolute(productBrowserPath(''))}/{classId}`,
			markdown: `${absolute(productBrowserPath(''))}/{classId}.md`,
			stateJson: `${SITE_ORIGIN}/api/experiences/product-browser/state?class={classId}`,
			document: `${absolute(PACKAGE_PATHS.document)}#{classId}`,
			index: absolute(PUBLICATION_INDEX_PATH),
		},
		presentation: {
			levels: [
				{ level: 'P0', what: 'semantic product information', resource: 'this file', requests: 1 },
				{
					level: 'P1',
					what: 'original static glyph images',
					resource: 'classes[].glyphPicture',
					requests: 'one per glyph',
				},
				{ level: 'P2', what: 'original composite images', resource: 'plate, classes[].stagePicture', requests: 1 },
				{
					level: 'P3',
					what: 'interactive image-based browser',
					resource: 'stagePicture.regions or plate + plateRegion',
					requests: 'one per level, or 1 with the plate',
				},
				{
					level: 'P4',
					what: 'interactive original SVG',
					resource: 'plateSvg (a link per glyph) or document',
					requests: 1,
				},
				{
					level: 'P5',
					what: 'interactive canonical 3D geometry',
					resource: 'models (glTF) or document (embedded, with scripts)',
					requests: 1,
				},
				{ level: 'P6', what: 'the original application', resource: 'website', requests: 'the website' },
			],
			interface: {
				view: 'one class at a time: its glyph large, its kinds below as selectable glyph cards, the trail of ancestors above',
				select: 'activating a kind card = action open(classId) = website link to that class',
				back: 'up = the parent; each trail step opens that ancestor',
				leaf: 'a class without kinds shows its glyph alone, with its depiction note when not settled',
				continue: 'a link to classes[].page keeps the selected class on the website',
				inspect: '3D turn of the current glyph from the models, when the host runs WebGL',
				stage:
					"layout[wide|narrow]: each glyph's box in percent of the stage (aspect = width / height); a model's origin stands at its box centre, isometric view, one glyph frame (1.5 units) across the box",
			},
		},
		rendering: {
			standard: 'Functional Glyph Visual Standard v1.0',
			projection: 'isometric; the 3D models are seen from (+x, +y, +z) by default, y up',
			theme: 'light; context tones (ground, wall, floor, groundwater) in their day colours',
		},
		plate: {
			...picture(PACKAGE_PATHS.plate, sizes, 'Every heat pump class as its v10r functional glyph'),
			svg: absolute(PACKAGE_PATHS.plateSvg),
		},
		models: {
			url: absolute(PACKAGE_PATHS.models),
			format: 'model/gltf-binary',
			bytes: built.glb.length,
			sha256: createHash('sha256').update(built.glb).digest('hex'),
			nodes: models.map((node) => ({ glyph: node.glyph, triangles: node.triangles, digest: digests.get(node.glyph) })),
			browser: {
				about:
					"The whole browser as one interactive 3D view: every glyph from this file and the models, placed by each state's layout, picked by its triangles to open a kind or go up. In a browser open document. In a chat preview use the guide's compact launch, which loads script (the published runtime, checked by Subresource Integrity); where outside scripts are refused, the guide's full document.",
				guide: absolute(PACKAGE_BROWSER_PATHS.guide),
				document: absolute(PACKAGE_BROWSER_PATHS.document),
				script: absolute(PACKAGE_BROWSER_PATHS.script),
			},
			oneGlyph: {
				class: GLYPH_MODEL_CLASS,
				about:
					'One glyph alone in every form, with a self-contained interactive viewer (WebGL, turn and zoom) to use as an HTML preview.',
				guide: absolute(glyphModelPaths(GLYPH_MODEL_CLASS).guide),
				viewer: absolute(glyphModelPaths(GLYPH_MODEL_CLASS).viewer),
				glb: absolute(glyphModelPaths(GLYPH_MODEL_CLASS).binary),
				gltf: absolute(glyphModelPaths(GLYPH_MODEL_CLASS).text),
				mesh: absolute(glyphModelPaths(GLYPH_MODEL_CLASS).mesh),
			},
		},
		document: absolute(PACKAGE_PATHS.document),
		entry: { children: (entry?.shown ?? []).map((shown) => shown.id), ...state('') },
		classes: HEAT_PUMP_CLASSES.map((productClass) => {
			const paths = publicationPaths(productClass.id);
			const node = nodeOf.get(productClass.glyph);
			return {
				id: productClass.id,
				label: productClass.label,
				path: classPathLabel(productClass.id),
				parent: parentOf(productClass.id),
				children: childrenOf(productClass.id),
				depiction: productClass.depiction,
				...(productClass.note ? { note: productClass.note } : {}),
				glyph: productClass.glyph,
				glyphShows: intentOf(productClass.glyph),
				glyphPicture: picture(
					paths.glyphPicture ?? '',
					sizes,
					`v10r functional glyph of ${classPathLabel(productClass.id)}`,
				),
				plateRegion: plate.get(productClass.id),
				...(node ? { modelNode: node.glyph } : {}),
				...state(productClass.id),
			};
		}),
	};
}

// ── Package document (experience.html) ────────────────────────────────────────────────────────

const ENTRY = 'entry';
const sectionId = (classId: string) => (classId === '' ? ENTRY : classId);

function glyphSymbols(colors: PictureColors): string {
	return PACKAGE_GLYPHS.map(
		(glyph) =>
			`<symbol id="g-${glyph}" viewBox="${GLYPH_VIEW_BOX}">${drawGlyph(glyph, 'full', 0)
				.paths.map((path) => pathElement(path, colors.fill(path)))
				.join('')}</symbol>`,
	).join('');
}

/** A document's two forms: served next to the pictures it shows, or one file carrying everything. */
export type PackageDocumentForm = { standalone: false } | { standalone: true; models: Uint8Array };

const relative = (sitePath: string) => sitePath.slice(productBrowserPath('').length + 1);

/** A class's glyph: an `<img>` of its glyph picture when served, the inline symbol when standalone. */
function glyphOf(classId: string, label: string, size: number, standalone: boolean): string {
	const glyph = byId.get(classId)?.glyph ?? '';
	if (standalone)
		return `<svg class="glyph" width="${size}" height="${size}" role="img" aria-label="${escapeXml(label)}"><use href="#g-${glyph}"/></svg>`;
	return `<img class="glyph" src="${relative(publicationPaths(classId).glyphPicture ?? '')}" width="${size}" height="${size}" alt="${escapeXml(label)}" loading="lazy">`;
}

function stateSection(classId: string, standalone: boolean): string {
	const view = classView(HEAT_PUMP_CLASSES, classId);
	if (!view) return '';
	const current = view.current;
	const trail = [
		`<a href="#${ENTRY}">All classes</a>`,
		...view.trail
			.filter((step) => step.id !== current?.id)
			.map((step) => `<a href="#${escapeXml(step.id)}">${escapeXml(step.label)}</a>`),
	];
	const kinds = view.unfolded || !current ? view.shown : [];
	const lines = [
		`<section class="state" id="${escapeXml(sectionId(classId))}">`,
		`<nav class="trail" aria-label="Trail">${trail.join(' › ')}</nav>`,
		`<h2>${escapeXml(current ? classPathLabel(current.id) : 'Heat pump product classes')}</h2>`,
	];
	if (current) {
		lines.push(
			`<figure class="current">${glyphOf(current.id, `v10r functional glyph of ${classPathLabel(current.id)}`, 220, standalone)}<div class="turn" data-glyph="${current.glyph}" hidden></div><figcaption>${escapeXml(intentOf(current.glyph))}</figcaption></figure>`,
		);
		if (current.depiction !== 'settled' && current.note)
			lines.push(`<p class="note">Depiction ${current.depiction}: ${escapeXml(current.note)}</p>`);
	}
	if (kinds.length > 0) {
		lines.push(
			`<h3>${current ? `Kinds of ${escapeXml(current.label)} (${kinds.length})` : 'Start here'}</h3>`,
			'<ul class="kinds">',
			...kinds.map(
				(kind) =>
					`<li><a href="#${escapeXml(kind.id)}">${glyphOf(kind.id, '', 120, standalone)}<span>${escapeXml(kind.label)}</span>${childrenOf(kind.id).length > 0 ? `<small>${childrenOf(kind.id).length} kinds</small>` : ''}</a></li>`,
			),
			'</ul>',
		);
	} else if (current) {
		lines.push(`<p>${escapeXml(current.label)} has no kinds below it in this hierarchy.</p>`);
	}
	const moves: string[] = [];
	if (current) moves.push(`<a href="#${escapeXml(sectionId(parentOf(current.id)))}">Up</a>`);
	moves.push(`<a class="continue" href="${absolute(productBrowserPath(classId))}">Continue on v10r.dev</a>`);
	lines.push(`<p class="moves">${moves.join(' · ')}</p>`, '</section>');
	return lines.join('\n');
}

/**
 * The script that turns the current glyph in 3D: a minimal reader for the package's own GLB and an
 * orthographic WebGL view (drag or arrow keys). The models come from the embedded copy in a
 * standalone document, else from `glyphs.glb` next to the document, on the first "Turn in 3D".
 */
export const TURN_SCRIPT = `(()=>{let model;const load=async()=>{const el=document.getElementById('glyph-models');
const bytes=el?Uint8Array.from(atob(el.textContent.trim()),c=>c.charCodeAt(0)):new Uint8Array(await (await fetch(new URL('glyphs.glb',document.baseURI))).arrayBuffer());
const dv=new DataView(bytes.buffer),jl=dv.getUint32(12,true);return{bytes,gltf:JSON.parse(new TextDecoder().decode(bytes.subarray(20,20+jl))),bin:20+jl+8};};
const arr=(m,i)=>{const a=m.gltf.accessors[i],v=m.gltf.bufferViews[a.bufferView],o=m.bin+v.byteOffset,n=a.count*({VEC3:3,VEC4:4,SCALAR:1})[a.type];
const T={5126:Float32Array,5121:Uint8Array,5123:Uint16Array,5125:Uint32Array}[a.componentType];return new T(m.bytes.buffer.slice(o,o+n*T.BYTES_PER_ELEMENT));};
const VS='attribute vec3 p;attribute vec4 c;uniform vec3 r,u,d,o;uniform float s,k;varying vec4 v;void main(){vec3 q=p-o;gl_Position=vec4(dot(q,r)/s*k,dot(q,u)/s,-dot(q,d)/(s*4.0),1.0);v=c;}';
const FS='precision mediump float;varying vec4 v;void main(){vec3 l=v.rgb;vec3 c=mix(l*12.92,1.055*pow(l,vec3(1.0/2.4))-0.055,step(0.0031308,l));gl_FragColor=vec4(c,v.a);}';
function view(m,box,glyph){const gltf=m.gltf,mesh=gltf.meshes.find(x=>x.name===glyph);if(!mesh)return;const cv=document.createElement('canvas');cv.width=cv.height=440;cv.className='turn-canvas';
cv.setAttribute('aria-label','Drag to turn the glyph');box.append(cv);const gl=cv.getContext('webgl',{antialias:true});if(!gl){cv.remove();return;}
const sh=(t,src)=>{const x=gl.createShader(t);gl.shaderSource(x,src);gl.compileShader(x);return x;};const pr=gl.createProgram();gl.attachShader(pr,sh(gl.VERTEX_SHADER,VS));gl.attachShader(pr,sh(gl.FRAGMENT_SHADER,FS));gl.linkProgram(pr);gl.useProgram(pr);
if(gl.getExtension('OES_element_index_uint')===null&&mesh.primitives.some(q=>gltf.accessors[q.indices].componentType===5125))return;
const parts=mesh.primitives.map(q=>{const b=(t,a)=>{const x=gl.createBuffer();gl.bindBuffer(t,x);gl.bufferData(t,a,gl.STATIC_DRAW);return x;};const pa=gltf.accessors[q.attributes.POSITION],ia=gltf.accessors[q.indices];
return{p:b(gl.ARRAY_BUFFER,arr(m,q.attributes.POSITION)),c:b(gl.ARRAY_BUFFER,arr(m,q.attributes.COLOR_0)),i:b(gl.ELEMENT_ARRAY_BUFFER,arr(m,q.indices)),n:ia.count,t:ia.componentType,blend:gltf.materials[q.material].alphaMode==='BLEND',min:pa.min,max:pa.max};});
const lo=[0,1,2].map(k=>Math.min(...parts.map(q=>q.min[k]))),hi=[0,1,2].map(k=>Math.max(...parts.map(q=>q.max[k])));const o=lo.map((x,k)=>(x+hi[k])/2);
const s=Math.hypot(hi[0]-lo[0],hi[1]-lo[1],hi[2]-lo[2])/2*1.05;const bg=(getComputedStyle(document.body).backgroundColor.match(/[\\d.]+/g)||[255,255,255]).map(Number).map(x=>x/255);
let yaw=Math.PI/4,pitch=Math.atan(1/Math.SQRT2);const L=n=>gl.getUniformLocation(pr,n),ap=gl.getAttribLocation(pr,'p'),ac=gl.getAttribLocation(pr,'c');
function draw(){const d=[Math.cos(pitch)*Math.sin(yaw),Math.sin(pitch),Math.cos(pitch)*Math.cos(yaw)];const r=[d[2],0,-d[0]],rl=Math.hypot(r[0],r[2]);r[0]/=rl;r[2]/=rl;
const u=[d[1]*r[2]-d[2]*r[1],d[2]*r[0]-d[0]*r[2],d[0]*r[1]-d[1]*r[0]];gl.viewport(0,0,cv.width,cv.height);gl.clearColor(bg[0],bg[1],bg[2],1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
gl.uniform3fv(L('r'),r);gl.uniform3fv(L('u'),u);gl.uniform3fv(L('d'),d);gl.uniform3fv(L('o'),o);gl.uniform1f(L('s'),s);gl.uniform1f(L('k'),cv.height/cv.width);gl.enable(gl.DEPTH_TEST);
for(const q of parts){gl.depthMask(!q.blend);if(q.blend){gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);}else gl.disable(gl.BLEND);
gl.bindBuffer(gl.ARRAY_BUFFER,q.p);gl.enableVertexAttribArray(ap);gl.vertexAttribPointer(ap,3,gl.FLOAT,false,0,0);gl.bindBuffer(gl.ARRAY_BUFFER,q.c);gl.enableVertexAttribArray(ac);gl.vertexAttribPointer(ac,4,gl.UNSIGNED_BYTE,true,0,0);
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,q.i);gl.drawElements(gl.TRIANGLES,q.n,q.t,0);}gl.depthMask(true);}
const turn=(dy,dp)=>{yaw+=dy;pitch=Math.max(-1.4,Math.min(1.4,pitch+dp));draw();};let drag;
cv.addEventListener('pointerdown',e=>{drag=[e.clientX,e.clientY];cv.setPointerCapture(e.pointerId);});cv.addEventListener('pointerup',()=>{drag=undefined;});
cv.addEventListener('pointermove',e=>{if(!drag)return;turn(-(e.clientX-drag[0])*0.01,(e.clientY-drag[1])*0.01);drag=[e.clientX,e.clientY];});
cv.tabIndex=0;cv.addEventListener('keydown',e=>{const k={ArrowLeft:[0.1,0],ArrowRight:[-0.1,0],ArrowUp:[0,0.1],ArrowDown:[0,-0.1]}[e.key];if(!k)return;e.preventDefault();turn(k[0],k[1]);});draw();box.dataset.ready='3d';}
for(const box of document.querySelectorAll('.turn')){const b=document.createElement('button');b.type='button';b.textContent='Turn in 3D';box.hidden=false;box.append(b);
b.addEventListener('click',async()=>{b.disabled=true;try{model??=await load();}catch{b.textContent='3D unavailable';return;}b.remove();box.previousElementSibling.style.display='none';view(model,box,box.dataset.glyph);});}})();
`;

const STYLE = (colors: PictureColors) => {
	const stage = srgbHex(colors.stage);
	const ink = srgbHex(colors.ink);
	return `body{margin:0;font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:${stage};color:${ink}}
a{color:inherit}
header,main,footer{max-width:60rem;margin:0 auto;padding:1rem}
.state{display:none}.state:target{display:block}main:not(:has(.state:target)) #${ENTRY}{display:block}
.trail{font-size:.9rem}.current{margin:0;display:flex;flex-direction:column;align-items:center}.current figcaption{max-width:36rem;text-align:center}
.kinds{list-style:none;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(10rem,1fr));gap:.75rem}
.kinds a{display:flex;flex-direction:column;align-items:center;padding:.5rem;border:1px solid ${ink}33;border-radius:.5rem;text-decoration:none;color:inherit}
.kinds a:hover,.kinds a:focus-visible{border-color:${ink}}.kinds small{opacity:.7}.note{font-style:italic}
.turn button{margin:.5rem;padding:.4rem .9rem;border-radius:.4rem;border:1px solid ${ink};background:transparent;color:inherit;cursor:pointer}
.turn-canvas{width:220px;height:220px;cursor:grab;touch-action:none}`;
};

/**
 * The package document (see the module doc). Served (`experience.html` served, plus a standalone form), it shows each class's
 * glyph picture and loads the script and the models next to it, so it stays a small page.
 * Standalone, it carries the glyphs as inline SVG, the script and the models in one file that
 * needs no request at all: a file to hand to a host (an upload), not a page the site serves.
 */
export function packageDocument(colors: PictureColors, form: PackageDocumentForm): string {
	const contract = PRODUCT_BROWSER_EXPERIENCE;
	const states = ['', ...HEAT_PUMP_CLASSES.map((entry) => entry.id)];
	// Served, the document sits next to the files it names; standalone, it names them on the site.
	const at = (sitePath: string) => (form.standalone ? absolute(sitePath) : relative(sitePath));
	return [
		'<!doctype html>',
		'<html lang="en">',
		'<head>',
		'<meta charset="utf-8">',
		'<meta name="viewport" content="width=device-width, initial-scale=1">',
		`<title>${escapeXml(contract.title)} — experience package</title>`,
		`<meta name="description" content="${escapeXml(contract.summary)} Every class with its original glyph in one document.">`,
		`<link rel="canonical" href="${absolute(PACKAGE_PATHS.document)}">`,
		`<link rel="alternate" type="application/json" href="${at(PACKAGE_PATHS.description)}">`,
		`<style>${STYLE(colors)}</style>`,
		'</head>',
		'<body>',
		form.standalone
			? `<svg width="0" height="0" style="position:absolute" aria-hidden="true">${glyphSymbols(colors)}</svg>`
			: '',
		'<header>',
		`<h1>${escapeXml(contract.title)}</h1>`,
		`<p>${escapeXml(contract.summary)} Every class and its original glyph (drawn by the v10r glyph kernel) is in this document. Select a kind to unfold it, use the trail or Up to go back, and continue on the website with the same class.</p>`,
		`<p>Data: <a href="${at(PACKAGE_PATHS.description)}">experience.json</a> · All glyphs on one picture: <a href="${at(PACKAGE_PATHS.plate)}">glyph plate (PNG)</a>, <a href="${at(PACKAGE_PATHS.plateSvg)}">SVG</a> · 3D: <a href="${at(PACKAGE_PATHS.models)}">glyphs.glb</a> (glTF 2.0)</p>`,
		'</header>',
		'<main>',
		...states.map((classId) => stateSection(classId, form.standalone)),
		'</main>',
		`<footer><p><em>${escapeXml(contract.snapshot({ classId: '' }).caveat)}</em></p></footer>`,
		form.standalone
			? `<script type="application/octet-stream" id="glyph-models">${Buffer.from(form.models).toString('base64')}</script>\n<script>${TURN_SCRIPT}</script>`
			: `<script src="${relative(PACKAGE_PATHS.script)}" defer></script>`,
		'</body>',
		'</html>',
		'',
	].join('\n');
}
