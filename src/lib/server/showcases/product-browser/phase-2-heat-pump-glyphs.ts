/**
 * The heat pump family exactly as Phase 2 shipped it, frozen: the baseline the glyph laboratory
 * draws beside the refined family (`#lib/showcases/3d/product-browser/heat-pump-glyphs.ts`), so
 * a change of visual language is judged against a picture and not a memory. Server-only, sent
 * to the laboratory as data, never to the browser page.
 *
 * Geometry here is not to be edited. The only addition is `relevance`, stated once at the end,
 * so the baseline geometry can also be drawn in the new look. Delete this file when the visual
 * standard is settled.
 */
import {
	box,
	cylinder,
	feature,
	type GlyphAxis,
	type GlyphDefinition,
	type GlyphFeature,
	type GlyphRelevance,
	type GlyphSolid,
	type GlyphTone,
	indicator,
} from '#lib/glyphs/glyph-definition.ts';
import type { Vec3 } from '#lib/schemas/product-composition.ts';

const PIPE = 0.07;
const BRINE_PIPE = 0.05;
const LINE = 0.03;

/** A horizontal pipe pair leaving a housing face at `x`, towards +x (`reach` > 0) or −x. */
function pipePair(
	ids: [string, string],
	roles: [string, string],
	tones: [GlyphTone, GlyphTone],
	x: number,
	reach: number,
	heights: [number, number],
	diameter = PIPE,
): GlyphFeature[] {
	return [0, 1].map((index) =>
		feature(ids[index], roles[index], [
			cylinder('pipe', 'x', diameter, Math.abs(reach), [x + reach / 2, heights[index], 0], tones[index]),
		]),
	);
}

const heatingPipes = (x: number, heights: [number, number], reach = 0.16) =>
	pipePair(
		['heating-flow', 'heating-return'],
		['heating flow', 'heating return'],
		['heating-flow', 'heating-return'],
		x,
		reach,
		heights,
	);

/** Twin square refrigerant lines leaving a housing face at `x`. */
const refrigerantLines = (x: number, reach: number, heights: [number, number]): GlyphFeature =>
	feature('refrigerant-lines', 'refrigerant lines', [
		box('liquid', [Math.abs(reach), LINE, LINE], [x + reach / 2, heights[0], 0.03], 'refrigerant'),
		box('gas', [Math.abs(reach), LINE, LINE], [x + reach / 2, heights[1], -0.03], 'refrigerant'),
	]);

const RING = 0.04;
const ringSides = (top: number, x: number) => ({
	front: box('front', [0.24, RING, RING], [x, top + RING / 2, 0.08], 'refrigerant'),
	back: box('back', [0.24, RING, RING], [x, top + RING / 2, -0.08], 'refrigerant'),
	left: box('left', [RING, RING, 0.12], [x - 0.1, top + RING / 2, 0], 'refrigerant'),
	right: box('right', [RING, RING, 0.12], [x + 0.1, top + RING / 2, 0], 'refrigerant'),
});

/** A closed square ring lying on a housing top at height `top`: the refrigerant circuit stays in here. */
const refrigerantRing = (top: number, x = 0): GlyphFeature =>
	feature('refrigerant-circuit', 'enclosed refrigerant circuit', Object.values(ringSides(top, x)));

/** The same ring left open on one side: half a refrigerant circuit, the other half being elsewhere. */
function refrigerantHalf(top: number, x: number, open: 'left' | 'right'): GlyphFeature {
	const { front, back, left, right } = ringSides(top, x);
	return feature('refrigerant-circuit', 'half of a refrigerant circuit, open towards the other unit', [
		front,
		back,
		open === 'left' ? right : left,
	]);
}

/**
 * A flat arrow: shaft, head, tip, pointing along `axis` in `direction`, its tip at `tip`. `flat`
 * is the axis it has no thickness on. Three boxes are all an axis-aligned arrow needs.
 */
function arrow(
	id: string,
	axis: GlyphAxis,
	direction: 1 | -1,
	tip: Vec3,
	flat: GlyphAxis,
	tone: GlyphTone,
): GlyphSolid[] {
	const along = { x: 0, y: 1, z: 2 }[axis];
	const thin = { x: 0, y: 1, z: 2 }[flat];
	const part = (name: string, width: number, length: number, behind: number) => {
		const size: Vec3 = [width, width, width];
		size[along] = length;
		size[thin] = 0.012;
		const at: Vec3 = [...tip];
		at[along] = tip[along] - direction * (behind + length / 2);
		return box(`${id}-${name}`, size, at, tone);
	};
	return [part('tip', 0.04, 0.03, 0), part('head', 0.11, 0.04, 0.03), part('shaft', 0.04, 0.16, 0.07)];
}

/** A fan seen from the front, centred at (`x`, `y`) on a face at `front`: dark disc, four blades, hub. */
const fan = (x: number, y: number, front: number): GlyphFeature =>
	feature('fan', 'fan', [
		cylinder('disc', 'z', 0.32, 0.02, [x, y, front + 0.01], 'trim'),
		cylinder('hub', 'z', 0.07, 0.03, [x, y, front + 0.035], 'casing'),
		box('blade-east', [0.1, 0.04, 0.015], [x + 0.085, y, front + 0.0275], 'casing'),
		box('blade-west', [0.1, 0.04, 0.015], [x - 0.085, y, front + 0.0275], 'casing'),
		box('blade-north', [0.04, 0.1, 0.015], [x, y + 0.085, front + 0.0275], 'casing'),
		box('blade-south', [0.04, 0.1, 0.015], [x, y - 0.085, front + 0.0275], 'casing'),
	]);

const control = (x: number, y: number, front: number): GlyphFeature =>
	feature('control', 'control panel', [box('panel', [0.12, 0.07, 0.02], [x, y, front + 0.01], 'trim')]);

// ── The generic heat pump and its four heat sources ──────────────────────────────────────────

const heatPump: GlyphDefinition = {
	id: 'heat-pump',
	level: 'G1',
	intent: 'A heat pump with no heat source implied: a housing, a control and the heating water pair.',
	features: [
		feature('housing', 'housing', [box('shell', [0.5, 0.5, 0.32], [0, 0, 0], 'casing')]),
		...heatingPipes(0.25, [0.1, -0.08]),
		control(-0.1, 0.14, 0.16),
	],
};

const airSource: GlyphDefinition = {
	id: 'air-source',
	level: 'G2',
	from: 'heat-pump',
	intent: 'Ambient air is the source: a fan in the housing front and a stream of air in front of it.',
	features: [
		feature('housing', 'housing', [box('shell', [0.6, 0.46, 0.3], [0, 0, 0], 'casing')]),
		...heatingPipes(0.3, [0.1, -0.08]),
		control(0.2, 0.14, 0.15),
		fan(-0.08, -0.02, 0.15),
		indicator('airflow', 'ambient air drawn towards the fan', [
			...arrow('near', 'z', -1, [-0.17, -0.02, 0.265], 'y', 'air'),
			...arrow('far', 'z', -1, [0.01, -0.02, 0.265], 'y', 'air'),
		]),
	],
};

/** The indoor unit the ground and water sources share: it stands on the ground slab. */
const groundStandingUnit: GlyphFeature[] = [
	feature('housing', 'housing', [box('shell', [0.34, 0.42, 0.3], [0.12, 0.23, 0], 'casing')]),
	...heatingPipes(0.29, [0.34, 0.2]),
	control(0.1, 0.36, 0.15),
	feature('ground', 'ground', [box('slab', [0.96, 0.04, 0.6], [0, 0, 0], 'ground')]),
];

/** Where the source-side pipes enter the ground, and the plane they run in. */
const SOURCE_X: [number, number] = [-0.36, -0.12];
const SOURCE_Z = 0.12;

/**
 * Source-side pipes from the housing's left face out and down into the ground: the supply runs
 * high and far, the return low and near, so neither crosses the other.
 */
const sourceRisers = (tone: GlyphTone): GlyphFeature[] => [
	feature('source-supply', 'source supply', [
		cylinder('run', 'x', BRINE_PIPE, 0.335, [-0.2175, 0.2, SOURCE_Z], tone),
		cylinder('drop', 'y', BRINE_PIPE, 0.155, [SOURCE_X[0], 0.0975, SOURCE_Z], tone),
	]),
	feature('source-return', 'source return', [
		cylinder('run', 'x', BRINE_PIPE, 0.095, [-0.0975, 0.1, SOURCE_Z], tone),
		cylinder('drop', 'y', BRINE_PIPE, 0.055, [SOURCE_X[1], 0.0475, SOURCE_Z], tone),
	]),
];

const groundSource: GlyphDefinition = {
	id: 'ground-source',
	level: 'G2',
	from: 'heat-pump',
	intent: 'The ground is the source: a closed brine loop runs down into it and back.',
	features: [
		...groundStandingUnit,
		...sourceRisers('brine'),
		feature('ground-loop', 'closed brine loop in the ground', [
			cylinder('down', 'y', BRINE_PIPE, 0.26, [SOURCE_X[0], -0.15, SOURCE_Z], 'brine'),
			cylinder('up', 'y', BRINE_PIPE, 0.26, [SOURCE_X[1], -0.15, SOURCE_Z], 'brine'),
			box('turn', [0.29, BRINE_PIPE, BRINE_PIPE], [-0.24, -0.305, SOURCE_Z], 'brine'),
		]),
	],
};

const groundwaterSource: GlyphDefinition = {
	id: 'groundwater-source',
	level: 'G2',
	from: 'heat-pump',
	intent: 'Groundwater is the source: one well draws it up, a second well returns it.',
	features: [
		...groundStandingUnit,
		...sourceRisers('groundwater'),
		feature('wells', 'extraction well and return well', [
			cylinder('extraction', 'y', 0.12, 0.28, [SOURCE_X[0], -0.16, SOURCE_Z], 'trim'),
			cylinder('return', 'y', 0.12, 0.28, [SOURCE_X[1], -0.16, SOURCE_Z], 'trim'),
		]),
		feature('groundwater', 'groundwater', [box('layer', [0.96, 0.05, 0.6], [0, -0.325, 0], 'groundwater')]),
		// Flat on the water, in front of the wells: the only place below ground the fixed view shows.
		indicator('groundwater-flow', 'water drawn into one well and returned from the other', [
			...arrow('in', 'z', -1, [SOURCE_X[0], -0.294, SOURCE_Z + 0.07], 'y', 'casing'),
			...arrow('out', 'z', 1, [SOURCE_X[1], -0.294, SOURCE_Z + 0.3], 'y', 'casing'),
		]),
	],
};

const flexibleSource: GlyphDefinition = {
	id: 'flexible-source',
	level: 'G2',
	from: 'heat-pump',
	intent:
		'The source is left open: a source-side pipe pair ends in the air, for whichever source configuration is connected.',
	features: pipePair(
		['source-supply', 'source-return'],
		['open source supply', 'open source return'],
		['brine', 'brine'],
		-0.25,
		-0.2,
		[0.1, -0.08],
		BRINE_PIPE,
	),
};

// ── Units of an air-to-water system ──────────────────────────────────────────────────────────

const monoblocOutdoorUnit: GlyphDefinition = {
	id: 'monobloc-outdoor-unit',
	level: 'G2',
	from: 'air-source',
	intent: 'An outdoor unit that holds the whole refrigerant circuit: only heating water leaves it.',
	features: [refrigerantRing(0.23, -0.05)],
};

const splitOutdoorUnit: GlyphDefinition = {
	id: 'split-outdoor-unit',
	level: 'G2',
	from: 'air-source',
	intent: 'An outdoor unit that holds half the refrigerant circuit: refrigerant lines leave it, not water.',
	without: ['heating-flow', 'heating-return'],
	features: [refrigerantLines(0.3, 0.16, [0.1, -0.08]), refrigerantHalf(0.23, -0.05, 'right')],
};

/** Heights at which pipes cross the building wall, in a unit's own cell (see `throughWall`). */
const INDOOR_INLET: [number, number] = [0.02, -0.16];

const hydraulicIndoorUnit: GlyphDefinition = {
	id: 'hydraulic-indoor-unit',
	level: 'G2',
	// Reuses the generic heat pump's structure; it is not classified as a heat pump.
	from: 'heat-pump',
	intent: 'An indoor unit with no refrigerant: water arrives from outdoors and leaves as heating water.',
	features: [
		feature('housing', 'housing', [box('shell', [0.3, 0.62, 0.3], [0, 0, 0], 'casing')]),
		...heatingPipes(0.15, [0.2, 0.06]),
		control(0, 0.2, 0.15),
		...pipePair(
			['water-inlet', 'water-outlet'],
			['water from the outdoor unit', 'water to the outdoor unit'],
			['heating-flow', 'heating-return'],
			-0.15,
			-0.31,
			INDOOR_INLET,
		),
	],
};

const splitIndoorUnit: GlyphDefinition = {
	id: 'split-indoor-unit',
	level: 'G2',
	from: 'hydraulic-indoor-unit',
	intent:
		'An indoor unit that holds the other half of the refrigerant circuit: refrigerant lines arrive, heating water leaves.',
	without: ['water-inlet', 'water-outlet'],
	features: [refrigerantLines(-0.15, -0.31, INDOOR_INLET), refrigerantHalf(0.31, 0, 'left')],
};

const indoorMonoblocUnit: GlyphDefinition = {
	id: 'indoor-monobloc-unit',
	level: 'G2',
	from: 'heat-pump',
	intent: 'An indoor unit that holds the whole refrigerant circuit: air reaches it through two ducts.',
	features: [
		feature('housing', 'housing', [box('shell', [0.34, 0.56, 0.3], [0.02, -0.03, 0], 'casing')]),
		...heatingPipes(0.19, [0.12, -0.02]),
		control(0.02, 0.14, 0.15),
		refrigerantRing(0.25, 0.02),
		feature('air-ducts', 'air intake and exhaust ducts', [
			box('intake', [0.31, 0.11, 0.11], [-0.305, 0.03, 0.08], 'air'),
			box('exhaust', [0.31, 0.11, 0.11], [-0.305, 0.03, -0.08], 'air'),
		]),
	],
};

const applianceInterface: GlyphDefinition = {
	id: 'appliance-interface',
	level: 'G1',
	intent: 'A control or communication interface: a flat wall-mounted box with a display and a cable.',
	features: [
		feature('housing', 'housing', [box('shell', [0.3, 0.4, 0.1], [0, 0.05, 0], 'casing')]),
		feature('control', 'display', [box('panel', [0.16, 0.1, 0.02], [0, 0.12, 0.06], 'trim')]),
		feature('control-cable', 'control cable', [box('cable', [LINE, 0.3, LINE], [0, -0.3, 0], 'trim')]),
	],
};

// ── Systems: units placed in a building cut open ─────────────────────────────────────────────

const GROUND_LEVEL = -0.2;
/** Members are drawn at half size; a unit of height `h` stands on the ground at this `y`. */
const MEMBER_SCALE = 0.5;
const standing = (height: number) => GROUND_LEVEL + (height * MEMBER_SCALE) / 2;

const buildingSection: GlyphDefinition = {
	id: 'building-section',
	level: 'G1',
	intent: 'Outdoors and indoors side by side: a ground slab, a low wall cut open, a floor slab.',
	features: [
		feature('ground', 'ground outdoors', [box('slab', [0.46, 0.04, 0.7], [-0.27, GROUND_LEVEL - 0.02, 0], 'ground')]),
		feature('wall', 'building wall', [box('section', [0.08, 0.26, 0.7], [0, GROUND_LEVEL + 0.09, 0], 'wall')]),
		feature('floor', 'floor indoors', [box('slab', [0.46, 0.04, 0.7], [0.27, GROUND_LEVEL - 0.02, 0], 'floor')]),
	],
};

/** Pipe stubs continuing indoors where an outdoor unit's pipes reach the wall, at the unit's own heights. */
const throughWall = (heights: [number, number], originY: number) =>
	heights.map((height) => originY + height * MEMBER_SCALE) as [number, number];

const outdoorMonobloc: GlyphDefinition = {
	id: 'outdoor-monobloc',
	level: 'G3',
	from: 'building-section',
	intent: 'A monobloc outdoors: the refrigerant stays in the outdoor unit and only water pipes enter the building.',
	members: [{ id: 'outdoor', glyph: 'monobloc-outdoor-unit', at: [-0.27, standing(0.46), 0], scale: MEMBER_SCALE }],
	features: pipePair(
		['indoor-flow', 'indoor-return'],
		['water pipe into the building', 'water pipe out of the building'],
		['heating-flow', 'heating-return'],
		0.04,
		0.1,
		throughWall([0.1, -0.08], standing(0.46)),
		PIPE * MEMBER_SCALE,
	),
};

const monoblocWithIndoorUnit: GlyphDefinition = {
	id: 'monobloc-with-indoor-unit',
	level: 'G3',
	from: 'outdoor-monobloc',
	intent: 'A monobloc outdoors with a hydraulic unit indoors: water pipes join the two through the wall.',
	without: ['indoor-flow', 'indoor-return'],
	members: [{ id: 'indoor', glyph: 'hydraulic-indoor-unit', at: [0.27, standing(0.62), 0], scale: MEMBER_SCALE }],
};

const splitSystem: GlyphDefinition = {
	id: 'split-system',
	level: 'G3',
	from: 'building-section',
	intent: 'A split system: refrigerant lines join an outdoor unit and an indoor unit through the wall.',
	members: [
		{ id: 'outdoor', glyph: 'split-outdoor-unit', at: [-0.27, standing(0.46), 0], scale: MEMBER_SCALE },
		{ id: 'indoor', glyph: 'split-indoor-unit', at: [0.27, standing(0.62), 0], scale: MEMBER_SCALE },
	],
};

const indoorMonobloc: GlyphDefinition = {
	id: 'indoor-monobloc',
	level: 'G3',
	from: 'building-section',
	intent: 'A monobloc indoors: the refrigerant stays in the indoor unit and air ducts pass through the wall.',
	members: [{ id: 'indoor', glyph: 'indoor-monobloc-unit', at: [0.27, standing(0.62), 0], scale: MEMBER_SCALE }],
	features: [
		feature('outdoor-air', 'air openings outdoors', [
			box('intake', [0.06, 0.055, 0.055], [-0.07, standing(0.62) + 0.015, 0.04], 'air'),
			box('exhaust', [0.06, 0.055, 0.055], [-0.07, standing(0.62) + 0.015, -0.04], 'air'),
		]),
	],
};

const indoorInstallation: GlyphDefinition = {
	id: 'indoor-installation',
	level: 'G3',
	from: 'building-section',
	intent:
		'A heat pump installed indoors. Nothing is said about where its refrigerant circuit is or how air reaches it.',
	members: [{ id: 'indoor', glyph: 'heat-pump', at: [0.27, standing(0.5), 0], scale: MEMBER_SCALE }],
};

/** Every glyph of the family, in the order the specimen sheet lists them. */
const AS_SHIPPED: readonly GlyphDefinition[] = [
	heatPump,
	airSource,
	groundSource,
	groundwaterSource,
	flexibleSource,
	monoblocOutdoorUnit,
	splitOutdoorUnit,
	hydraulicIndoorUnit,
	splitIndoorUnit,
	indoorMonoblocUnit,
	applianceInterface,
	buildingSection,
	outdoorMonobloc,
	monoblocWithIndoorUnit,
	splitSystem,
	indoorMonobloc,
	indoorInstallation,
];

/** What the Phase 2 features are to their glyphs, by id: Phase 2 did not say. */
const PHASE_2_RELEVANCE: Record<string, GlyphRelevance> = {
	ground: 'context',
	wall: 'context',
	floor: 'context',
	groundwater: 'context',
	'heating-flow': 'function',
	'heating-return': 'function',
	'refrigerant-lines': 'function',
	'refrigerant-circuit': 'function',
	'source-supply': 'function',
	'source-return': 'function',
	'ground-loop': 'function',
	'water-inlet': 'function',
	'water-outlet': 'function',
	'indoor-flow': 'function',
	'indoor-return': 'function',
	'air-ducts': 'function',
	'outdoor-air': 'function',
};

export const PHASE_2_HEAT_PUMP_GLYPHS: readonly GlyphDefinition[] = AS_SHIPPED.map((definition) => ({
	...definition,
	features: definition.features?.map((stated) =>
		PHASE_2_RELEVANCE[stated.id] ? { ...stated, relevance: PHASE_2_RELEVANCE[stated.id] } : stated,
	),
}));
