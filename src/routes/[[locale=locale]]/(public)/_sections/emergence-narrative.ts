/**
 * The landing page's spatial narrative, "the emergence of order from complexity": one network whose
 * nodes keep their identities through five chapters, from a tangle to the five discipline drawings
 * of the gateways that follow it. A 2D emulation of Scroll-Driven Spatial Transformation
 * (`docs/blueprint/3d/scroll-driven-spatial-transformation.md`): the model is plain data, every
 * chapter's picture is a pure function of it, and the browser moves between the chapters' own
 * pictures by narrative progress. The build draws the stills from it; the moving picture's lazy chunk
 * computes the same model in the browser, so the document carries no copy of it.
 */
import { DISCIPLINE_HREFS, type DisciplineHref } from '#lib/nav/disciplines.ts';

export const EMERGENCE_CHAPTERS = ['complexity', 'understanding', 'refinement', 'emulation', 'foundations'] as const;
export type EmergenceChapter = (typeof EMERGENCE_CHAPTERS)[number];

export const EMERGENCE_VIEW = { width: 320, height: 152 } as const;

const PLATE = { width: 200, height: 88, scale: 0.48 } as const;

export const PLATE_FRAMES: Record<DisciplineHref, { x: number; y: number }> = {
	'/ontology': { x: 8, y: 22 },
	'/code-garden': { x: 112, y: 22 },
	'/cost-efficiency': { x: 216, y: 22 },
	'/scalability': { x: 60, y: 88 },
	'/assurance': { x: 164, y: 88 },
};

export const plateBox = (href: DisciplineHref) => ({
	...PLATE_FRAMES[href],
	width: PLATE.width * PLATE.scale,
	height: PLATE.height * PLATE.scale,
});

type Point = readonly [number, number];

const ANCHORS: Record<DisciplineHref, readonly Point[]> = {
	'/ontology': [
		[100, 48],
		[40, 74],
		[100, 74],
		[160, 74],
		[60, 22],
		[140, 22],
	],
	'/code-garden': [
		[100, 76],
		[70, 32],
		[100, 16],
		[132, 38],
		[82, 32],
		[120, 22],
	],
	'/cost-efficiency': [
		[128, 34],
		[16, 72],
		[72, 58],
		[192, 27],
	],
	'/scalability': [
		[115, 42],
		[22, 64],
		[51, 58],
		[82, 50],
		[148, 34],
		[179, 24],
	],
	'/assurance': [
		[95, 36],
		[31, 62],
		[63, 52],
		[127, 28],
		[159, 20],
	],
};

const GROUP_OF: Record<DisciplineHref, string> = {
	'/ontology': 'onto',
	'/code-garden': 'garden',
	'/cost-efficiency': 'cost',
	'/scalability': 'scale',
	'/assurance': 'assure',
};

const memberOf = (discipline: DisciplineHref, index: number) => `${GROUP_OF[discipline]}${index}`;

const MOTIF_CENTERS: Record<DisciplineHref, Point> = {
	'/ontology': [44, 92],
	'/code-garden': [102, 56],
	'/cost-efficiency': [160, 100],
	'/scalability': [218, 56],
	'/assurance': [276, 92],
};
const MOTIF_SCALE = 0.26;

export type EmergenceTone = 'ink' | 'faint' | 'accent';

export interface EmergenceNode {
	id: string;
	x: number;
	y: number;
	opacity: number;
	tone: EmergenceTone;
}

export interface EmergenceEdge {
	id: string;
	from: string;
	to: string;
	tone: EmergenceTone;
	dashed: boolean;
}

/** One chapter's picture: every node (an invisible one keeps its place), and only the edges it shows. */
export interface EmergencePicture {
	chapter: EmergenceChapter;
	nodes: EmergenceNode[];
	edges: EmergenceEdge[];
	/** The bound the refinement chapter draws its converging paths under. */
	limit: number;
	/** The gateway drawings, shown as the last chapter settles. */
	plates: number;
}

interface CoreNode {
	id: string;
	discipline: DisciplineHref;
	anchor: Point;
	rank: number;
	hub: boolean;
}

const CORE: readonly CoreNode[] = DISCIPLINE_HREFS.flatMap((discipline) =>
	ANCHORS[discipline].map((anchor, index) => ({
		id: memberOf(discipline, index),
		discipline,
		anchor,
		rank: index,
		hub: index === 0,
	})),
);

/** Duplicates of a core node: present in the tangle, named as such once understood, merged away after. */
const DUPLICATES: readonly { id: string; twin: string }[] = (
	[
		['/ontology', 3],
		['/code-garden', 4],
		['/cost-efficiency', 2],
		['/scalability', 2],
		['/assurance', 1],
		['/ontology', 4],
		['/code-garden', 1],
		['/scalability', 5],
		['/assurance', 4],
	] as const
).map(([discipline, index], order) => ({ id: `twin${order}`, twin: memberOf(discipline, index) }));

/** A small deterministic generator, so the tangle is the same in every build. */
function sequence(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = state;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

const round = (value: number) => Math.round(value * 10) / 10;

const ALL_IDS = [...CORE.map((node) => node.id), ...DUPLICATES.map((node) => node.id)];

const STRATA: readonly (readonly string[])[] = [
	CORE.filter((node) => node.hub).map((node) => node.id),
	CORE.filter((node) => !node.hub && node.rank <= 2).map((node) => node.id),
	CORE.filter((node) => node.rank > 2).map((node) => node.id),
];
const STRATUM_Y = [26, 70, 118] as const;

function strataPositions(): Map<string, Point> {
	const positions = new Map<string, Point>();
	STRATA.forEach((ids, level) => {
		const step = (EMERGENCE_VIEW.width - 32) / ids.length;
		for (const [index, id] of ids.entries()) positions.set(id, [16 + step * (index + 0.5), STRATUM_Y[level]]);
	});
	for (const { id, twin } of DUPLICATES) {
		const [x, y] = positions.get(twin) as Point;
		positions.set(id, [x + 7, y + 14]);
	}
	return positions;
}

function convergedPositions(understood: Map<string, Point>): Map<string, Point> {
	const funnel = [0.5, 0.72, 0.9];
	const positions = new Map<string, Point>();
	STRATA.forEach((ids, level) => {
		for (const id of ids) {
			const [x, y] = understood.get(id) as Point;
			positions.set(id, [EMERGENCE_VIEW.width / 2 + (x - EMERGENCE_VIEW.width / 2) * funnel[level], y + 6]);
		}
	});
	for (const { id, twin } of DUPLICATES) positions.set(id, positions.get(twin) as Point);
	return positions;
}

function tanglePositions(): Map<string, Point> {
	const next = sequence(156);
	const positions = new Map<string, Point>();
	for (const id of ALL_IDS) positions.set(id, [14 + next() * (EMERGENCE_VIEW.width - 28), 12 + next() * 128]);
	return positions;
}

function motifPositions(): Map<string, Point> {
	const positions = new Map<string, Point>();
	for (const node of CORE) {
		const [cx, cy] = MOTIF_CENTERS[node.discipline];
		const [ax, ay] = node.anchor;
		positions.set(node.id, [cx + (ax - PLATE.width / 2) * MOTIF_SCALE, cy + (ay - PLATE.height / 2) * MOTIF_SCALE]);
	}
	for (const { id, twin } of DUPLICATES) positions.set(id, positions.get(twin) as Point);
	return positions;
}

function platePositions(): Map<string, Point> {
	const positions = new Map<string, Point>();
	for (const node of CORE) {
		const { x, y } = PLATE_FRAMES[node.discipline];
		positions.set(node.id, [x + node.anchor[0] * PLATE.scale, y + node.anchor[1] * PLATE.scale]);
	}
	for (const { id, twin } of DUPLICATES) positions.set(id, positions.get(twin) as Point);
	return positions;
}

const edgeId = (from: string, to: string) => `${from}-${to}`;

function hierarchy(understood: Map<string, Point>): [string, string][] {
	const links: [string, string][] = [];
	for (let level = 1; level < STRATA.length; level++) {
		for (const id of STRATA[level]) {
			const [x] = understood.get(id) as Point;
			const parent = STRATA[level - 1].reduce((best, candidate) =>
				Math.abs((understood.get(candidate) as Point)[0] - x) < Math.abs((understood.get(best) as Point)[0] - x)
					? candidate
					: best,
			);
			links.push([parent, id]);
		}
	}
	return links;
}

const MOTIF_LINKS: [string, string][] = CORE.filter((node) => !node.hub).map((node) => [
	memberOf(node.discipline, 0),
	node.id,
]);

const COMPOSITION_LINKS: [string, string][] = DISCIPLINE_HREFS.slice(1).map((discipline, index) => [
	memberOf(DISCIPLINE_HREFS[index], 0),
	memberOf(discipline, 0),
]);

function tangleLinks(hierarchyLinks: [string, string][]): [string, string][] {
	const next = sequence(1556);
	const seen = new Set(hierarchyLinks.map(([a, b]) => edgeId(a, b)));
	const links: [string, string][] = [];
	while (links.length < 30) {
		const a = ALL_IDS[Math.floor(next() * ALL_IDS.length)];
		const b = ALL_IDS[Math.floor(next() * ALL_IDS.length)];
		if (a === b || seen.has(edgeId(a, b)) || seen.has(edgeId(b, a))) continue;
		seen.add(edgeId(a, b));
		links.push([a, b]);
	}
	return links;
}

const edge = (from: string, to: string, tone: EmergenceTone, dashed = false): EmergenceEdge => ({
	id: edgeId(from, to),
	from,
	to,
	tone,
	dashed,
});

export function emergencePictures(): EmergencePicture[] {
	const understood = strataPositions();
	const hierarchyLinks = hierarchy(understood);
	const tangle = tangleLinks(hierarchyLinks);
	const duplicateLinks = DUPLICATES.map(({ id, twin }): [string, string] => [twin, id]);
	const isDuplicate = new Set(DUPLICATES.map((node) => node.id));

	const nodes = (positions: Map<string, Point>, look: (id: string) => Pick<EmergenceNode, 'opacity' | 'tone'>) =>
		ALL_IDS.map((id) => {
			const [x, y] = positions.get(id) as Point;
			return { id, x: round(x), y: round(y), ...look(id) };
		});

	const hubs = new Set(CORE.filter((node) => node.hub).map((node) => node.id));
	const landmark = (id: string): EmergenceTone => (id === memberOf('/ontology', 0) ? 'accent' : 'ink');

	return [
		{
			chapter: 'complexity',
			nodes: nodes(tanglePositions(), () => ({ opacity: 1, tone: 'ink' })),
			edges: [
				...hierarchyLinks.map(([a, b]) => edge(a, b, 'faint')),
				...duplicateLinks.map(([a, b]) => edge(a, b, 'faint')),
				...tangle.map(([a, b]) => edge(a, b, 'faint')),
			],
			limit: 0,
			plates: 0,
		},
		{
			chapter: 'understanding',
			nodes: nodes(understood, (id) => ({
				opacity: 1,
				tone: isDuplicate.has(id) ? 'faint' : landmark(id),
			})),
			edges: [
				...hierarchyLinks.map(([a, b]) => edge(a, b, 'ink')),
				...duplicateLinks.map(([a, b]) => edge(a, b, 'faint', true)),
			],
			limit: 0,
			plates: 0,
		},
		{
			chapter: 'refinement',
			nodes: nodes(convergedPositions(understood), (id) => ({
				opacity: isDuplicate.has(id) ? 0 : 1,
				tone: landmark(id),
			})),
			edges: hierarchyLinks.map(([a, b]) => edge(a, b, 'ink')),
			limit: 1,
			plates: 0,
		},
		{
			chapter: 'emulation',
			nodes: nodes(motifPositions(), (id) => ({
				opacity: isDuplicate.has(id) ? 0 : 1,
				tone: hubs.has(id) ? 'accent' : 'ink',
			})),
			edges: [
				...MOTIF_LINKS.map(([a, b]) => edge(a, b, 'ink')),
				...COMPOSITION_LINKS.map(([a, b]) => edge(a, b, 'accent', true)),
			],
			limit: 0,
			plates: 0,
		},
		{
			chapter: 'foundations',
			nodes: nodes(platePositions(), () => ({ opacity: 0, tone: 'ink' })),
			edges: [],
			limit: 0,
			plates: 1,
		},
	];
}

export const EMERGENCE_LIMIT_Y = 16;

/**
 * The five pictures as the browser's moving picture reads them: node ids once, then per chapter
 * each node's place and look and each edge as a pair of node positions in that list.
 */
export interface EmergenceModel {
	ids: string[];
	tones: EmergenceTone[];
	pictures: Array<{
		nodes: number[];
		edges: number[];
		limit: number;
		plates: number;
	}>;
}

export function emergenceModel(pictures: readonly EmergencePicture[]): EmergenceModel {
	const ids = pictures[0].nodes.map((node) => node.id);
	const tones: EmergenceTone[] = ['ink', 'faint', 'accent'];
	const at = new Map(ids.map((id, index) => [id, index]));
	return {
		ids,
		tones,
		pictures: pictures.map((picture) => ({
			nodes: picture.nodes.flatMap((node) => [node.x, node.y, node.opacity, tones.indexOf(node.tone)]),
			edges: picture.edges.flatMap((edge) => [
				at.get(edge.from) ?? 0,
				at.get(edge.to) ?? 0,
				tones.indexOf(edge.tone) + (edge.dashed ? tones.length : 0),
			]),
			limit: picture.limit,
			plates: picture.plates,
		})),
	};
}

/** A still picture's strokes, one path per look: every edge of a look in one outline, every node of a tone in one row of marks. */
export function stillStrokes(picture: EmergencePicture) {
	const at = new Map(picture.nodes.map((node) => [node.id, node]));
	const edges = new Map<string, string[]>();
	for (const edge of picture.edges) {
		const look = `em-${edge.tone}${edge.dashed ? ' em-dashed' : ''}`;
		const [from, to] = [at.get(edge.from), at.get(edge.to)];
		if (!from || !to) continue;
		edges.set(look, [...(edges.get(look) ?? []), `M${from.x} ${from.y}L${to.x} ${to.y}`]);
	}
	const dots = new Map<EmergenceTone, string[]>();
	for (const node of picture.nodes) {
		if (node.opacity === 0) continue;
		dots.set(node.tone, [...(dots.get(node.tone) ?? []), `${node.x} ${node.y}`]);
	}
	return {
		edges: [...edges].map(([look, parts]) => ({ look, d: parts.join('') })),
		dots: [...dots].map(([tone, points]) => ({ tone, d: `M${points.join(' ')}` })),
	};
}
