/**
 * "From Intention to Architecture": the reference exhibit of Scroll-Driven Spatial Transformation
 * (`docs/blueprint/3d/scroll-driven-spatial-transformation.md`), which specializes Adaptive
 * Spatial Rendering (`docs/blueprint/3d/adaptive-spatial-rendering.md`). It tells what
 * Velociraptor is for, in one picture that changes chapter by chapter: an intention unfolds into
 * the concepts it names, patterns are chosen for them, composed through explicit interfaces,
 * bounded, checked, and stand as an architecture that carries a flow.
 *
 * A visual metaphor, not a method and not evidence: nothing pictured here has been verified, and
 * the chapters are not a required order of work.
 *
 * One glyph per chapter, each complete on its own, in one space. The narrative's identity is in
 * the ids: every solid keeps its feature and solid id in every chapter it appears in, so moving
 * between chapters is `blendPoses` of two poses. The seed's four stones become the concepts, then
 * the footings; the keystone that crowns the seed crowns the finished arch; the three patterns
 * chosen from the catalogue are the two pillars and the lintel. Nothing about the movement is
 * authored, and no solid appears from a point.
 *
 * Tones: the kernel's tone vocabulary was written for heat pumps (`GLYPH_TONES`); like the parcel
 * route, this family borrows tones by role and never lets a tone carry meaning alone:
 * `heating-flow` the intention (the keystone), `air` its spark and the evidence, `refrigerant` the chosen patterns,
 * `heating-return` the interfaces, `brine` the flow the system carries.
 */
import {
	box,
	cylinder,
	feature,
	type GlyphDefinition,
	type GlyphFeature,
	type GlyphLevel,
	type GlyphRelevance,
	type GlyphSolid,
	indicator,
	prism,
} from '#lib/glyphs/glyph-definition.ts';
import type { Vec3 } from '#lib/schemas/product-composition.ts';

/** The chapters, in reading order. */
export const NARRATIVE_CHAPTERS = [
	'intention',
	'ontology',
	'selection',
	'composition',
	'cost',
	'verification',
	'realization',
] as const;
export type NarrativeChapter = (typeof NARRATIVE_CHAPTERS)[number];

/** Top of the ground plate, from the chapter the catalogue appears in. */
const FLOOR = -0.3;

/** A keystone: wider at the top than at the bottom, stretched along z. */
const KEYSTONE: readonly (readonly [number, number])[] = [
	[-0.55, -1],
	[0.55, -1],
	[1, 1],
	[-1, 1],
];
/** A diamond on its point, for a mark that is not a part: the spark, the open question. */
const DIAMOND: readonly (readonly [number, number])[] = [
	[0, -1],
	[1, 0],
	[0, 1],
	[-1, 0],
];
/** An arrow head pointing along +z, seen from above. */
const HEAD: readonly (readonly [number, number])[] = [
	[-1, -1],
	[1, 0],
	[-1, 1],
];

const keystone = (size: Vec3, at: Vec3, relevance: GlyphRelevance): GlyphFeature =>
	feature('keystone', 'keystone', [prism('stone', 'z', KEYSTONE, size, at, 'heating-flow')], { relevance });

/** The seed's four stones, the ontology's concepts and the architecture's footings: one feature throughout. */
const CONCEPTS = ['a', 'b', 'c', 'd'] as const;
const concepts = (size: Vec3, at: readonly Vec3[], relevance: GlyphRelevance): GlyphFeature =>
	feature(
		'concepts',
		'concepts',
		CONCEPTS.map((id, index) => box(id, size, at[index], 'casing')),
		{ relevance },
	);

/** The relationships between concepts: a hub, four beams and a tie up to the intention. */
function relations(y: number, tieTop: number, relevance: GlyphRelevance): GlyphFeature {
	const beam = 0.024;
	const reach = 0.19;
	const middle = 0.05 + reach / 2;
	return feature(
		'relations',
		'relationships',
		[
			cylinder('hub', 'y', 0.1, 0.1, [0, y, 0], 'trim'),
			box('w', [reach, beam, beam], [-middle, y, 0], 'trim'),
			box('e', [reach, beam, beam], [middle, y, 0], 'trim'),
			box('n', [beam, beam, reach], [0, y, -middle], 'trim'),
			box('s', [beam, beam, reach], [0, y, middle], 'trim'),
			cylinder('tie', 'y', beam, tieTop - (y + 0.05), [0, (tieTop + y + 0.05) / 2, 0], 'trim'),
		],
		{ relevance },
	);
}

const TILE: Vec3 = [0.14, 0.03, 0.14];
const TILE_Y = FLOOR + TILE[1] / 2;

const plate = (size: Vec3): GlyphFeature =>
	feature('library', 'ground of the library', [box('plate', size, [0, FLOOR - size[1] / 2, 0], 'floor')], {
		relevance: 'context',
	});

/** Patterns that are not chosen: they stay in the catalogue. */
const catalogue = (): GlyphFeature =>
	feature(
		'catalogue',
		'pattern catalogue',
		(
			[
				[-0.24, 0.24],
				[0, 0.24],
				[0.24, 0.24],
			] as const
		).map(([x, z], index) => box(`t${index + 1}`, TILE, [x, TILE_Y, z], 'casing')),
		{ relevance: 'context' },
	);

/** Where the architecture stands: two pillars, a lintel across them, the keystone on top. */
const PILLAR_X = 0.2;
const PILLAR: Vec3 = [0.14, 0.36, 0.14];
const FOOTING: Vec3 = [0.14, 0.06, 0.14];
const FOOTING_TOP = FLOOR + FOOTING[1];
const PILLAR_TOP = FOOTING_TOP + PILLAR[1];
const INTERFACE_TOP = PILLAR_TOP + 0.02;
const LINTEL: Vec3 = [0.54, 0.1, 0.16];
const LINTEL_TOP = INTERFACE_TOP + LINTEL[1];

const patterns = (solids: readonly GlyphSolid[], relevance: GlyphRelevance): GlyphFeature =>
	feature('patterns', 'chosen patterns', solids, { relevance });

const architecture = {
	concepts: (relevance: GlyphRelevance) =>
		concepts(
			FOOTING,
			[
				[-PILLAR_X, FLOOR + FOOTING[1] / 2, -0.08],
				[PILLAR_X, FLOOR + FOOTING[1] / 2, 0.08],
				[PILLAR_X, FLOOR + FOOTING[1] / 2, -0.08],
				[-PILLAR_X, FLOOR + FOOTING[1] / 2, 0.08],
			],
			relevance,
		),
	/** Two of the ontology's beams stay as ties between the footings; the rest of it is gone. */
	ties: (relevance: GlyphRelevance) =>
		feature(
			'relations',
			'ties between footings',
			[
				box('w', [2 * (PILLAR_X - FOOTING[0] / 2), 0.024, 0.024], [0, FLOOR + FOOTING[1] / 2, -0.08], 'trim'),
				box('e', [2 * (PILLAR_X - FOOTING[0] / 2), 0.024, 0.024], [0, FLOOR + FOOTING[1] / 2, 0.08], 'trim'),
			],
			{ relevance },
		),
	patterns: (relevance: GlyphRelevance) =>
		patterns(
			[
				box('west', PILLAR, [-PILLAR_X, FOOTING_TOP + PILLAR[1] / 2, 0], 'refrigerant'),
				box('east', PILLAR, [PILLAR_X, FOOTING_TOP + PILLAR[1] / 2, 0], 'refrigerant'),
				box('lintel', LINTEL, [0, INTERFACE_TOP + LINTEL[1] / 2, 0], 'refrigerant'),
			],
			relevance,
		),
	interfaces: (relevance: GlyphRelevance) =>
		feature(
			'interfaces',
			'interfaces',
			[
				box('i1', [0.14, 0.02, 0.14], [-PILLAR_X, PILLAR_TOP + 0.01, 0], 'heating-return'),
				box('i2', [0.14, 0.02, 0.14], [PILLAR_X, PILLAR_TOP + 0.01, 0], 'heating-return'),
			],
			{ relevance },
		),
	keystone: (relevance: GlyphRelevance) => keystone([0.2, 0.1, 0.16], [0, LINTEL_TOP + 0.05, 0], relevance),
};

/** The resource bound: the twelve edges of the box the architecture has to fit. */
function bound(relevance: GlyphRelevance): GlyphFeature {
	const [x, z, low, high] = [0.33, 0.19, FLOOR + 0.01, 0.39];
	const rail = 0.02;
	const solids: GlyphSolid[] = [];
	for (const [index, [sx, sz]] of (
		[
			[-1, -1],
			[1, -1],
			[-1, 1],
			[1, 1],
		] as const
	).entries()) {
		solids.push(box(`post-${index + 1}`, [rail, high - low + rail, rail], [sx * x, (high + low) / 2, sz * z], 'trim'));
	}
	for (const [level, y] of [
		['low', low],
		['high', high],
	] as const) {
		for (const side of [-1, 1] as const) {
			const n = side < 0 ? 1 : 2;
			solids.push(box(`${level}-x-${n}`, [2 * x - rail, rail, rail], [0, y, side * z], 'trim'));
			solids.push(box(`${level}-z-${n}`, [rail, rail, 2 * z - rail], [side * x, y, 0], 'trim'));
		}
	}
	return feature('bound', 'resource bound', solids, { relevance });
}

/** Evidence on what was checked; one open question where nothing was. */
const evidence = (): GlyphFeature =>
	indicator('evidence', 'evidence that holds', [
		box('e1', [0.06, 0.06, 0.012], [-PILLAR_X, 0, PILLAR[2] / 2 + 0.006], 'air'),
		box('e2', [0.06, 0.06, 0.012], [PILLAR_X, 0, PILLAR[2] / 2 + 0.006], 'air'),
	]);
const openQuestion = (): GlyphFeature =>
	indicator(
		'question',
		'open question',
		[
			prism(
				'q',
				'z',
				DIAMOND,
				[0.06, 0.06, 0.012],
				[0, INTERFACE_TOP + LINTEL[1] / 2, LINTEL[2] / 2 + 0.006],
				'heating-flow',
			),
		],
		{ relevance: 'context' },
	);

/** What the finished system carries: a flow through the arch and out of its bound. */
const flow = (): GlyphFeature =>
	indicator('flow', 'flow through the system', [
		box('f1', [0.05, 0.04, 0.06], [0, -0.18, -0.12], 'brine'),
		box('f2', [0.05, 0.04, 0.06], [0, -0.18, 0], 'brine'),
		box('f3', [0.05, 0.04, 0.06], [0, -0.18, 0.12], 'brine'),
		prism('head', 'y', HEAD, [0.08, 0.04, 0.06], [0, -0.18, 0.22], 'brine'),
	]);

/** The four concepts spread out on the axes, as the ontology lays them out, at height `y`. */
const PLUS: readonly (readonly [number, number])[] = [
	[-0.3, 0],
	[0.3, 0],
	[0, -0.3],
	[0, 0.3],
];
const ontologyConcepts = (y: number, relevance: GlyphRelevance) =>
	concepts(
		[0.12, 0.12, 0.12],
		PLUS.map(([x, z]) => [x, y, z] as Vec3),
		relevance,
	);
/** The concepts above their footings, the beams already ties between them: the ontology settling. */
const settlingConcepts = (y: number): GlyphFeature[] => {
	const [footings, ties] = [architecture.concepts('support'), architecture.ties('support')];
	const lift = (solid: GlyphSolid): GlyphSolid => ({ ...solid, at: [solid.at[0], solid.at[1] + y, solid.at[2]] });
	return [
		{ ...footings, solids: footings.solids.map(lift) },
		{ ...ties, solids: ties.solids.map(lift) },
	];
};

/** The catalogue's chosen patterns, lifted out of it; the lintel's highest, out of the pillars' way. */
const chosen = (relevance: GlyphRelevance) =>
	patterns(
		[
			box('west', TILE, [-0.24, -0.17, -0.24], 'refrigerant'),
			box('east', TILE, [0.24, -0.17, -0.24], 'refrigerant'),
			box('lintel', TILE, [0, -0.05, -0.24], 'refrigerant'),
		],
		relevance,
	);

/** What every chapter from composition on stands on. */
const standing = (keystoneRelevance: GlyphRelevance, interfaces: GlyphRelevance): GlyphFeature[] => [
	architecture.concepts('support'),
	architecture.ties('support'),
	architecture.patterns('subject'),
	architecture.interfaces(interfaces),
	architecture.keystone(keystoneRelevance),
];

/**
 * The narrative's path: the seven chapters in reading order, and the interludes a move goes
 * through so that solids wait their turn instead of passing through each other.
 */
const STATIONS: readonly {
	id: string;
	chapter?: NarrativeChapter;
	level: GlyphLevel;
	intent: string;
	features: readonly GlyphFeature[];
}[] = [
	{
		id: 'intention',
		chapter: 'intention',
		level: 'G1',
		intent: 'An intention as a seed: four stones crowned by a keystone, and its spark.',
		features: [
			concepts(
				[0.18, 0.18, 0.18],
				[
					[-0.09, -0.11, -0.09],
					[0.09, -0.11, 0.09],
					[0.09, -0.11, -0.09],
					[-0.09, -0.11, 0.09],
				],
				'subject',
			),
			keystone([0.4, 0.14, 0.3], [0, 0.05, 0], 'function'),
			indicator('spark', 'intention', [prism('glow', 'y', DIAMOND, [0.07, 0.12, 0.07], [0, 0.22, 0], 'air')]),
		],
	},
	{
		id: 'spread',
		level: 'G1',
		intent: 'Interlude: the stones spread out as concepts before anything joins them.',
		features: [
			ontologyConcepts(-0.1, 'function'),
			keystone([0.3, 0.1, 0.22], [0, 0.17, 0], 'support'),
			indicator('spark', 'intention', [prism('glow', 'y', DIAMOND, [0.07, 0.12, 0.07], [0, 0.34, 0], 'air')]),
		],
	},
	{
		id: 'ontology',
		chapter: 'ontology',
		level: 'G2',
		intent: 'The intention unfolds into concepts and the relationships between them.',
		features: [
			ontologyConcepts(-0.1, 'function'),
			relations(-0.1, 0.12, 'function'),
			keystone([0.3, 0.1, 0.22], [0, 0.17, 0], 'support'),
		],
	},
	{
		id: 'rise',
		level: 'G2',
		intent: 'Interlude: the ontology rises to make room under it.',
		features: [
			ontologyConcepts(0.1, 'support'),
			relations(0.1, 0.3, 'support'),
			keystone([0.3, 0.1, 0.22], [0, 0.35, 0], 'support'),
		],
	},
	{
		id: 'selection',
		chapter: 'selection',
		level: 'G2',
		intent: 'A catalogue of patterns under the ontology, three of them chosen.',
		features: [
			ontologyConcepts(0.1, 'support'),
			relations(0.1, 0.3, 'support'),
			keystone([0.3, 0.1, 0.22], [0, 0.35, 0], 'support'),
			plate([0.72, 0.02, 0.72]),
			catalogue(),
			chosen('function'),
		],
	},
	{
		id: 'loosen',
		level: 'G2',
		intent: 'Interlude: the hub lets go; two relationships remain.',
		features: [
			ontologyConcepts(0.1, 'support'),
			{
				...relations(0.1, 0.3, 'support'),
				solids: relations(0.1, 0.3, 'support').solids.filter((solid) => solid.id === 'w' || solid.id === 'e'),
			},
			keystone([0.3, 0.1, 0.22], [0, 0.35, 0], 'support'),
			plate([0.72, 0.02, 0.72]),
			catalogue(),
			chosen('subject'),
		],
	},
	{
		id: 'gather',
		level: 'G2',
		intent: 'Interlude: the two relationships become ties; two concepts step aside to let them through.',
		features: [
			concepts(
				[0.12, 0.12, 0.12],
				[
					[-0.3, 0.1, 0],
					[0.3, 0.1, 0],
					[PILLAR_X, 0.1, -0.3],
					[-PILLAR_X, 0.1, 0.3],
				],
				'support',
			),
			settlingConcepts(0.37)[1],
			keystone([0.3, 0.1, 0.22], [0, 0.35, 0], 'support'),
			plate([0.72, 0.02, 0.72]),
			catalogue(),
			chosen('subject'),
		],
	},
	{
		id: 'settle',
		level: 'G2',
		intent: 'Interlude: the ontology lets go of its hub and stands over the footings it becomes.',
		features: [
			...settlingConcepts(0.37),
			keystone([0.3, 0.1, 0.22], [0, 0.35, 0], 'support'),
			plate([0.72, 0.02, 0.72]),
			catalogue(),
			chosen('subject'),
		],
	},
	{
		id: 'found',
		level: 'G2',
		intent: 'Interlude: the concepts come down as footings, tied together.',
		features: [
			...settlingConcepts(0),
			keystone([0.3, 0.1, 0.22], [0, 0.35, 0], 'support'),
			plate([0.72, 0.02, 0.72]),
			catalogue(),
			chosen('subject'),
		],
	},
	{
		id: 'raise',
		level: 'G3',
		intent: 'Interlude: the pillars rise on the footings; the lintel waits above them.',
		features: [
			architecture.concepts('support'),
			architecture.ties('support'),
			patterns(
				[
					box('west', PILLAR, [-PILLAR_X, FOOTING_TOP + PILLAR[1] / 2, 0], 'refrigerant'),
					box('east', PILLAR, [PILLAR_X, FOOTING_TOP + PILLAR[1] / 2, 0], 'refrigerant'),
					box('lintel', LINTEL, [0, 0.25, 0], 'refrigerant'),
				],
				'subject',
			),
			keystone([0.2, 0.1, 0.16], [0, 0.35, 0], 'subject'),
			plate([0.72, 0.02, 0.72]),
			catalogue(),
		],
	},
	{
		id: 'composition',
		chapter: 'composition',
		level: 'G3',
		intent: 'The chosen patterns assembled as pillars and a lintel, joined at explicit interfaces.',
		features: [plate([0.72, 0.02, 0.72]), catalogue(), ...standing('subject', 'function')],
	},
	{
		id: 'prune',
		level: 'G3',
		intent: 'Interlude: the unused catalogue leaves and the ground shrinks to the footprint.',
		features: [plate([0.6, 0.02, 0.4]), ...standing('support', 'support')],
	},
	{
		id: 'cost',
		chapter: 'cost',
		level: 'G3',
		intent: 'What is not needed is gone; the architecture stands inside a resource bound.',
		features: [plate([0.6, 0.02, 0.4]), ...standing('support', 'support'), bound('function')],
	},
	{
		id: 'verification',
		chapter: 'verification',
		level: 'G3',
		intent: 'Evidence on what was checked, and one open question.',
		features: [
			plate([0.6, 0.02, 0.4]),
			...standing('support', 'support'),
			bound('support'),
			evidence(),
			openQuestion(),
		],
	},
	{
		id: 'realization',
		chapter: 'realization',
		level: 'G3',
		intent: 'A working architecture carrying a flow, crowned by the intention it began as.',
		features: [
			plate([0.6, 0.02, 0.4]),
			...standing('function', 'support'),
			bound('context'),
			evidence(),
			openQuestion(),
			flow(),
		],
	},
];

/** The glyph that draws a station of the path. */
const stationGlyph = (id: string): string => `narrative-${id}`;

/** The glyph that draws a chapter at rest. */
export const narrativeGlyph = (chapter: NarrativeChapter): string => stationGlyph(chapter);

/** Every station of the path in order, by glyph: what a page poses and hands to `narrativePose`. */
export const NARRATIVE_PATH: readonly { glyph: string; interlude?: true }[] = STATIONS.map((station) => ({
	glyph: stationGlyph(station.id),
	...(station.chapter ? {} : { interlude: true as const }),
}));

export const INTENTION_TO_ARCHITECTURE_GLYPHS: readonly GlyphDefinition[] = STATIONS.map((station) => ({
	id: stationGlyph(station.id),
	level: station.level,
	intent: station.intent,
	features: station.features,
}));
