/**
 * The heat pump glyph family for `/showcases/3d/product-browser`: illustrative and
 * manufacturer-neutral. Each glyph says one thing a sibling does not, with shape first and
 * tone second.
 *
 * The visual vocabulary, used the same way in every glyph:
 * - **water circuit** — round pipes, always a pair, flow above return;
 * - **brine circuit** — thinner round pipes that close into a loop;
 * - **refrigerant** — thin square twin lines between units; a closed square **ring** marked flat
 *   on top of a housing (an indicator, not a part) says the whole refrigerant circuit is inside it, and a ring left open on one side
 *   says half of it is: the two halves of a split system open towards each other;
 * - **air** — square ducts are parts; moving air is an **indicator**: flat arrows, never round;
 * - **indicators** — flat, unshaded arrows say that something flows and which way (air towards a
 *   fan, groundwater up one well and down the other). Parts are shaded solids; a flow is not;
 * - **direction marks** — a small dark arrow head lying on a pipe or duct says which way its
 *   content runs, as such marks do on real pipework. Free arrows have the tone of what flows;
 *   a mark on a conduit is dark, because the conduit already has that tone;
 * - **motion** — what a feature does at work is stated on it once (`motion`) and travels with it:
 *   a fan turns, arrows and marks travel the way they point, a refrigerant circuit pulses. A
 *   refrigerant circuit has no arrow and no direction: the family does not say which way it runs;
 * - **outdoors** — a ground slab; **indoors** — a floor slab behind a low wall (a building cut
 *   open, so the wall never hides what stands behind it);
 * - **housings** — never plain boxes: vertical edges are cut off, a dark base lifts them off the
 *   ground (rails outdoors, a plinth indoors), and each kind of unit has its own front (a fan
 *   beside a service panel outdoors, a gauge under the control indoors).
 *
 * What each feature is to its glyph is stated as `relevance`: circuits, pipes and flows are
 * `function`, the equipment the `subject`, bases `support`, and ground, water, wall and floor
 * `context`. Refinements a small drawing can lose are marked `detail`; direction marks are among them.
 *
 * Sources for the distinctions drawn here are listed in docs/blueprint/3d/product-browser.md.
 * Nothing here sizes, rates or certifies a product.
 */
import {
	box,
	chamfered,
	cylinder,
	type FlowHeading,
	feature,
	type GlyphAxis,
	type GlyphDefinition,
	type GlyphFeature,
	type GlyphSolid,
	type GlyphTone,
	indicator,
	prism,
} from '#lib/glyphs/glyph-definition.ts';
import type { Vec3 } from '#lib/schemas/product-composition.ts';

export const PIPE = 0.07;
export const BRINE_PIPE = 0.05;
export const LINE = 0.03;
/** How far a pipe's collar, the square plate it leaves a face through, stands off that face. */
const COLLAR = 0.02;
const FUNCTION = { relevance: 'function' } as const;
const CONTEXT = { relevance: 'context' } as const;

const AXIS_INDEX = { x: 0, y: 1, z: 2 } as const;
const NEXT_AXIS: Record<GlyphAxis, GlyphAxis> = { x: 'y', y: 'z', z: 'x' };

/** A flat part of an arrow along `axis`: `length` long, ending `behind` its `tip`, no thickness on `flat`. */
function arrowPart(
	axis: GlyphAxis,
	direction: 1 | -1,
	tip: Vec3,
	flat: GlyphAxis,
	width: number,
	length: number,
	behind: number,
): [Vec3, Vec3] {
	const size: Vec3 = [width, width, width];
	size[AXIS_INDEX[axis]] = length;
	size[AXIS_INDEX[flat]] = 0.012;
	const at: Vec3 = [...tip];
	at[AXIS_INDEX[axis]] = tip[AXIS_INDEX[axis]] - direction * (behind + length / 2);
	return [size, at];
}

/** A flat triangular arrow head pointing along `axis` in `direction`, its point at `tip`. */
export function arrowHead(
	id: string,
	axis: GlyphAxis,
	direction: 1 | -1,
	tip: Vec3,
	flat: GlyphAxis,
	tone: GlyphTone,
	width = 0.11,
	length = 0.07,
): GlyphSolid {
	// The head's outline lies in the two axes after `flat`; the point is on whichever `axis` is.
	const first = NEXT_AXIS[flat] === axis;
	const point: [number, number] = first ? [direction, 0] : [0, direction];
	const base: [number, number][] = first
		? [
				[-direction, direction],
				[-direction, -direction],
			]
		: [
				[-direction, -direction],
				[direction, -direction],
			];
	return prism(id, flat, [point, ...base], ...arrowPart(axis, direction, tip, flat, width, length, 0), tone);
}

/**
 * A flat arrow pointing along `axis` in `direction`, its tip at `tip`: a shaft and a triangular
 * head. `flat` is the axis it has no thickness on.
 */
export const arrow = (
	id: string,
	axis: GlyphAxis,
	direction: 1 | -1,
	tip: Vec3,
	flat: GlyphAxis,
	tone: GlyphTone,
): GlyphSolid[] => [
	arrowHead(`${id}-head`, axis, direction, tip, flat, tone),
	box(`${id}-shaft`, ...arrowPart(axis, direction, tip, flat, 0.04, 0.16, 0.07), tone),
];

/** Seconds a direction mark or an arrow takes to travel once, and a fan to turn once. */
export const FLOW_PERIOD = 2.4;
const FAN_PERIOD = 2.4;
const MARK_LENGTH = 0.05;

/**
 * Direction marks on a horizontal pipe pair leaving a face at `x`: one arrow head lying on each
 * pipe. `outward` says, pipe by pipe, whether its content runs away from the face.
 */
export function directionMarks(
	id: string,
	role: string,
	x: number,
	reach: number,
	heights: [number, number],
	outward: [boolean, boolean],
	diameter = PIPE,
): GlyphFeature {
	const away = Math.sign(reach) as 1 | -1;
	const middle = x + (reach + away * COLLAR) / 2;
	const directions = outward.map((out) => (out ? away : -away) as 1 | -1);
	return indicator(
		id,
		role,
		directions.map((direction, index) =>
			arrowHead(
				index === 0 ? 'first' : 'second',
				'x',
				direction,
				[middle + (direction * MARK_LENGTH) / 2, heights[index] + diameter / 2 + 0.006, 0],
				'y',
				'trim',
				diameter,
				MARK_LENGTH,
			),
		),
		{
			relevance: 'support',
			detail: true,
			motion: {
				kind: 'flow',
				along: directions.map((direction): FlowHeading => (direction > 0 ? '+x' : '-x')),
				travel: 0.06,
				period: FLOW_PERIOD,
			},
		},
	);
}

/** A horizontal pipe pair leaving a housing face at `x`, towards +x (`reach` > 0) or −x. */
export function pipePair(
	ids: [string, string],
	roles: [string, string],
	tones: [GlyphTone, GlyphTone],
	x: number,
	reach: number,
	heights: [number, number],
	diameter = PIPE,
): GlyphFeature[] {
	const away = Math.sign(reach);
	return [0, 1].map((index) =>
		feature(
			ids[index],
			roles[index],
			[
				box('collar', [COLLAR, diameter * 1.3, diameter * 1.3], [x + (away * COLLAR) / 2, heights[index], 0], 'trim'),
				cylinder(
					'pipe',
					'x',
					diameter,
					Math.abs(reach) - COLLAR,
					[x + (reach + away * COLLAR) / 2, heights[index], 0],
					tones[index],
				),
			],
			FUNCTION,
		),
	);
}

/** The heating water pair, with its direction marks: the flow leaves the unit, the return comes back. */
export const heatingPipes = (x: number, heights: [number, number], reach = 0.16): GlyphFeature[] => [
	...pipePair(
		['heating-flow', 'heating-return'],
		['heating flow', 'heating return'],
		['heating-flow', 'heating-return'],
		x,
		reach,
		heights,
	),
	directionMarks('heating-direction', 'heating water leaving and returning', x, reach, heights, [true, false]),
];

/** Twin square refrigerant lines leaving a housing face at `x`. */
const refrigerantLines = (x: number, reach: number, heights: [number, number]): GlyphFeature =>
	feature(
		'refrigerant-lines',
		'refrigerant lines',
		[
			box('liquid', [Math.abs(reach), LINE, LINE], [x + reach / 2, heights[0], 0.03], 'refrigerant'),
			box('gas', [Math.abs(reach), LINE, LINE], [x + reach / 2, heights[1], -0.03], 'refrigerant'),
		],
		FUNCTION,
	);

/**
 * A refrigerant circuit at work pulses as a whole. It has no direction: which way the refrigerant
 * runs depends on the operating mode, and the family does not state one.
 */
const CIRCUIT_AT_WORK = { motion: { kind: 'pulse', depth: 0.6, period: 1.8 } } as const;

const RING = 0.04;
/** The ring is a sign, not a part: a flat marking on the housing top, as thin as an arrow. */
const MARK = 0.012;
const ringSides = (top: number, x: number) => ({
	front: box('front', [0.24, MARK, RING], [x, top + MARK / 2, 0.08], 'refrigerant'),
	back: box('back', [0.24, MARK, RING], [x, top + MARK / 2, -0.08], 'refrigerant'),
	left: box('left', [RING, MARK, 0.12], [x - 0.1, top + MARK / 2, 0], 'refrigerant'),
	right: box('right', [RING, MARK, 0.12], [x + 0.1, top + MARK / 2, 0], 'refrigerant'),
});

/** A closed square ring lying on a housing top at height `top`: the refrigerant circuit stays in here. */
const refrigerantRing = (top: number, x = 0): GlyphFeature =>
	indicator('refrigerant-circuit', 'enclosed refrigerant circuit', Object.values(ringSides(top, x)), CIRCUIT_AT_WORK);

/** The same ring left open on one side: half a refrigerant circuit, the other half being elsewhere. */
function refrigerantHalf(top: number, x: number, open: 'left' | 'right'): GlyphFeature {
	const { front, back, left, right } = ringSides(top, x);
	return indicator(
		'refrigerant-circuit',
		'half of a refrigerant circuit, open towards the other unit',
		[front, back, open === 'left' ? right : left],
		CIRCUIT_AT_WORK,
	);
}

/** One blade pointing east, swept: narrow at the hub, wide at the tip. The others are this turned. */
const BLADE: [number, number][] = [
	[-1, -0.35],
	[1, -1],
	[1, 0.3],
	[-1, 0.35],
];
const quarterTurns = (outline: [number, number][], turns: number): [number, number][] =>
	turns === 0
		? outline
		: quarterTurns(
				outline.map(([u, v]) => [-v, u] as [number, number]),
				turns - 1,
			);

/**
 * A fan seen from the front, centred at (`x`, `y`) on a face at `front`: a dark recess, four swept
 * blades, a hub. `open` leaves the recess out and darkens the blades, for a picture that shows
 * what stands behind the fan.
 */
export function fan(x: number, y: number, front: number, open = false): GlyphFeature {
	const blade = (id: string, turns: number, dx: number, dy: number) =>
		prism(
			`blade-${id}`,
			'z',
			quarterTurns(BLADE, turns),
			turns % 2 === 0 ? [0.1, 0.085, 0.012] : [0.085, 0.1, 0.012],
			[x + dx, y + dy, front + 0.026],
			open ? 'trim' : 'casing',
		);
	// The recess and the hub are round about the fan's axis, so turning the feature moves the blades alone.
	return feature(
		'fan',
		'fan',
		[
			...(open ? [] : [cylinder('disc', 'z', 0.32, 0.02, [x, y, front + 0.01], 'trim')]),
			cylinder('hub', 'z', 0.09, 0.03, [x, y, front + 0.035], 'casing'),
			blade('east', 0, 0.1, 0),
			blade('north', 1, 0, 0.1),
			blade('west', 2, -0.1, 0),
			blade('south', 3, 0, -0.1),
		],
		{ motion: { kind: 'rotate', axis: 'z', about: [x, y, front], period: FAN_PERIOD, fold: 4 } },
	);
}

/** A control panel on a face at `front`, and the display on it. */
export const control = (x: number, y: number, front: number): GlyphFeature[] => [
	feature('control', 'control panel', [box('panel', [0.14, 0.08, 0.015], [x, y, front + 0.0075], 'trim')]),
	feature('display', 'display', [box('screen', [0.07, 0.035, 0.008], [x - 0.02, y + 0.005, front + 0.019], 'air')], {
		detail: true,
	}),
];

const CUT = 0.03;
const BASE = 0.03;

/**
 * A housing filling the box `size` at `at`: a shell with its vertical edges cut off, standing on
 * a dark base. Indoors the base is a recessed plinth; outdoors two rails, as such units stand.
 */
export function housing(
	[width, height, depth]: Vec3,
	[x, y, z]: Vec3,
	base: 'plinth' | 'rails' = 'plinth',
): GlyphFeature[] {
	const low = y - height / 2 + BASE / 2;
	return [
		feature('housing', 'housing', [
			chamfered('shell', 'y', CUT, [width, height - BASE, depth], [x, y + BASE / 2, z], 'casing'),
		]),
		feature(
			'base',
			base === 'rails' ? 'mounting rails' : 'plinth',
			base === 'rails'
				? [
						box('left', [0.05, BASE, depth], [x - width / 3, low, z], 'trim'),
						box('right', [0.05, BASE, depth], [x + width / 3, low, z], 'trim'),
					]
				: [box('plinth', [width - 0.08, BASE, depth - 0.08], [x, low, z], 'trim')],
			{ relevance: 'support', detail: true },
		),
	];
}

/** A thin dark line on a face at `front`: where one panel of the housing ends and the next begins. */
const seam = (size: [number, number], x: number, y: number, front: number): GlyphFeature =>
	feature('seam', 'panel seam', [box('line', [...size, 0.006], [x, y, front + 0.003], 'trim')], { detail: true });

// ── The generic heat pump and its four heat sources ──────────────────────────────────────────

const heatPump: GlyphDefinition = {
	id: 'heat-pump',
	level: 'G1',
	intent: 'A heat pump with no heat source implied: a housing, a control and the heating water pair.',
	features: [
		...housing([0.5, 0.5, 0.32], [0, 0, 0]),
		...heatingPipes(0.25, [0.1, -0.08]),
		...control(-0.1, 0.14, 0.16),
	],
};

const airSource: GlyphDefinition = {
	id: 'air-source',
	level: 'G2',
	from: 'heat-pump',
	intent: 'Ambient air is the source: a fan in the housing front and a stream of air in front of it.',
	features: [
		...housing([0.6, 0.46, 0.3], [0, 0, 0], 'rails'),
		...heatingPipes(0.3, [0.1, -0.08]),
		...control(0.2, 0.14, 0.15),
		fan(-0.08, -0.02, 0.15),
		seam([0.01, 0.36], 0.105, 0.015, 0.15),
		indicator(
			'airflow',
			'ambient air drawn towards the fan',
			[
				...arrow('near', 'z', -1, [-0.17, -0.02, 0.265], 'y', 'air'),
				...arrow('far', 'z', -1, [0.01, -0.02, 0.265], 'y', 'air'),
			],
			{ motion: { kind: 'flow', along: ['-z', '-z'], travel: 0.1, period: FLOW_PERIOD } },
		),
	],
};

/** The indoor unit the ground and water sources share: it stands on the ground slab. */
const groundStandingUnit: GlyphFeature[] = [
	...housing([0.34, 0.42, 0.3], [0.12, 0.23, 0]),
	...heatingPipes(0.29, [0.34, 0.2]),
	...control(0.12, 0.36, 0.15),
	feature('ground', 'ground', [box('slab', [0.92, 0.04, 0.46], [0, 0, 0], 'ground')], CONTEXT),
];

/** Where the source-side pipes enter the ground, and the plane they run in. */
const SOURCE_X: [number, number] = [-0.36, -0.12];
const SOURCE_Z = 0.09;
/** Where a direction mark lies on the front of a source pipe. */
const LOOP_FRONT = SOURCE_Z + BRINE_PIPE / 2 + 0.006;

/** The stretch of a source pipe within the ground slab: what makes it one pipe from unit to loop. */
const entering = (x: number, tone: GlyphTone): GlyphSolid => ({
	...cylinder('entry', 'y', BRINE_PIPE, 0.04, [x, 0, SOURCE_Z], tone),
	inside: 'ground',
});

/**
 * Source-side pipes from the housing's left face out and down into the ground: the supply runs
 * high and far, the return low and near, so neither crosses the other.
 */
const sourceRisers = (tone: GlyphTone): GlyphFeature[] => [
	feature(
		'source-supply',
		'source supply',
		[
			cylinder('run', 'x', BRINE_PIPE, 0.335, [-0.2175, 0.2, SOURCE_Z], tone),
			cylinder('drop', 'y', BRINE_PIPE, 0.155, [SOURCE_X[0], 0.0975, SOURCE_Z], tone),
			entering(SOURCE_X[0], tone),
		],
		FUNCTION,
	),
	feature(
		'source-return',
		'source return',
		[
			cylinder('run', 'x', BRINE_PIPE, 0.095, [-0.0975, 0.1, SOURCE_Z], tone),
			cylinder('drop', 'y', BRINE_PIPE, 0.055, [SOURCE_X[1], 0.0475, SOURCE_Z], tone),
			entering(SOURCE_X[1], tone),
		],
		FUNCTION,
	),
];

const groundSource: GlyphDefinition = {
	id: 'ground-source',
	level: 'G2',
	from: 'heat-pump',
	intent: 'The ground is the source: a closed brine loop runs down into it and back.',
	features: [
		...groundStandingUnit,
		...sourceRisers('brine'),
		feature(
			'ground-loop',
			'closed brine loop in the ground',
			[
				cylinder('supply-leg', 'y', BRINE_PIPE, 0.26, [SOURCE_X[0], -0.15, SOURCE_Z], 'brine'),
				cylinder('return-leg', 'y', BRINE_PIPE, 0.26, [SOURCE_X[1], -0.15, SOURCE_Z], 'brine'),
				box('turn', [0.29, BRINE_PIPE, BRINE_PIPE], [-0.24, -0.305, SOURCE_Z], 'brine'),
			],
			FUNCTION,
		),
		// Round the loop in the order the brine runs: down the return leg, along the turn, up the
		// supply leg to the unit. The marks take turns in that order, which is what reads as a circuit.
		indicator(
			'brine-circulation',
			'brine circulating through the closed loop',
			[
				arrowHead('falling', 'y', -1, [SOURCE_X[1], -0.175, LOOP_FRONT], 'z', 'trim', BRINE_PIPE, MARK_LENGTH),
				arrowHead('turning', 'x', -1, [-0.265, -0.305, LOOP_FRONT], 'z', 'trim', BRINE_PIPE, MARK_LENGTH),
				arrowHead('rising', 'y', 1, [SOURCE_X[0], -0.125, LOOP_FRONT], 'z', 'trim', BRINE_PIPE, MARK_LENGTH),
			],
			{
				relevance: 'support',
				detail: true,
				motion: { kind: 'flow', along: ['-y', '-x', '+y'], travel: 0.08, period: 3.6 },
			},
		),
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
			cylinder('extraction', 'y', 0.12, 0.28, [SOURCE_X[0], -0.16, SOURCE_Z], 'wall'),
			cylinder('return', 'y', 0.12, 0.28, [SOURCE_X[1], -0.16, SOURCE_Z], 'wall'),
		]),
		feature('groundwater', 'groundwater', [box('layer', [0.92, 0.05, 0.52], [0, -0.325, 0], 'groundwater')], CONTEXT),
		// Flat on the water, in front of the wells: the only place below ground the fixed view shows.
		indicator(
			'groundwater-flow',
			'water drawn into one well and returned from the other',
			[
				...arrow('in', 'z', -1, [SOURCE_X[0], -0.294, SOURCE_Z + 0.07], 'y', 'groundwater'),
				...arrow('out', 'z', 1, [SOURCE_X[1], -0.294, SOURCE_Z + 0.3], 'y', 'groundwater'),
			],
			{ motion: { kind: 'flow', along: ['-z', '+z'], travel: 0.06, period: FLOW_PERIOD } },
		),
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
	without: ['heating-flow', 'heating-return', 'heating-direction'],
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
		...housing([0.3, 0.62, 0.3], [0, 0, 0]),
		...heatingPipes(0.15, [0.2, 0.06]),
		...control(0, 0.2, 0.15),
		feature(
			'gauge',
			'pressure gauge',
			[
				cylinder('rim', 'z', 0.085, 0.012, [0, 0.06, 0.156], 'trim'),
				cylinder('dial', 'z', 0.055, 0.008, [0, 0.06, 0.166], 'air'),
			],
			{ detail: true },
		),
		seam([0.22, 0.01], 0, -0.03, 0.15),
		...pipePair(
			['water-inlet', 'water-outlet'],
			['water from the outdoor unit', 'water to the outdoor unit'],
			['heating-flow', 'heating-return'],
			-0.15,
			-0.31,
			INDOOR_INLET,
		),
		directionMarks(
			'water-direction',
			'water arriving from and returning to the outdoor unit',
			-0.15,
			-0.31,
			INDOOR_INLET,
			[false, true],
		),
	],
};

const splitIndoorUnit: GlyphDefinition = {
	id: 'split-indoor-unit',
	level: 'G2',
	from: 'hydraulic-indoor-unit',
	intent:
		'An indoor unit that holds the other half of the refrigerant circuit: refrigerant lines arrive, heating water leaves.',
	without: ['water-inlet', 'water-outlet', 'water-direction'],
	features: [refrigerantLines(-0.15, -0.31, INDOOR_INLET), refrigerantHalf(0.31, 0, 'left')],
};

const indoorMonoblocUnit: GlyphDefinition = {
	id: 'indoor-monobloc-unit',
	level: 'G2',
	from: 'heat-pump',
	intent: 'An indoor unit that holds the whole refrigerant circuit: air reaches it through two ducts.',
	features: [
		...housing([0.34, 0.56, 0.3], [0.02, -0.03, 0]),
		...heatingPipes(0.19, [0.12, -0.02]),
		...control(0.02, 0.14, 0.15),
		refrigerantRing(0.25, 0.02),
		feature(
			'air-ducts',
			'air intake and exhaust ducts',
			[
				box('intake', [0.31, 0.11, 0.11], [-0.305, 0.03, 0.08], 'air'),
				box('exhaust', [0.31, 0.11, 0.11], [-0.305, 0.03, -0.08], 'air'),
			],
			FUNCTION,
		),
		seam([0.26, 0.01], 0.02, -0.08, 0.15),
		// Lying on the ducts: air comes in through the intake and leaves through the exhaust.
		indicator(
			'duct-airflow',
			'air arriving through the intake duct and leaving through the exhaust duct',
			[
				arrowHead('intake', 'x', 1, [-0.28, 0.091, 0.08], 'y', 'trim', 0.08, 0.06),
				arrowHead('exhaust', 'x', -1, [-0.34, 0.091, -0.08], 'y', 'trim', 0.08, 0.06),
			],
			{
				relevance: 'support',
				detail: true,
				motion: { kind: 'flow', along: ['+x', '-x'], travel: 0.08, period: FLOW_PERIOD },
			},
		),
	],
};

const applianceInterface: GlyphDefinition = {
	id: 'appliance-interface',
	level: 'G1',
	intent: 'A control or communication interface: a flat wall-mounted box with a display and a cable.',
	features: [
		feature('housing', 'housing', [chamfered('shell', 'z', CUT, [0.3, 0.4, 0.1], [0, 0.05, 0], 'casing')]),
		// The one thing an interface does that a picture can show: its display is on.
		feature('control', 'display', [box('panel', [0.16, 0.1, 0.02], [0, 0.12, 0.06], 'trim')], {
			motion: { kind: 'pulse', depth: 0.35, period: 2.4 },
		}),
		feature('keys', 'keys', [box('row', [0.16, 0.03, 0.01], [0, 0.0, 0.055], 'trim')], { detail: true }),
		feature('control-cable', 'control cable', [box('cable', [LINE, 0.3, LINE], [0, -0.3, 0], 'trim')], {
			relevance: 'support',
		}),
	],
};

// ── Systems: units placed in a building cut open ─────────────────────────────────────────────

const GROUND_LEVEL = -0.2;
/** Members are drawn smaller than alone; a unit of height `h` stands on the ground at this `y`. */
const MEMBER_SCALE = 0.56;
/** Where a unit stands so that its pipes, 0.46 from its centre in its own cell, end at the wall face. */
const UNIT_X = 0.04 + 0.46 * MEMBER_SCALE;
const standing = (height: number) => GROUND_LEVEL + (height * MEMBER_SCALE) / 2;
const SECTION_DEPTH = 0.4;

const WALL = 0.08;

/**
 * The stretches of a connection within the wall, one per line: with them a pipe is one pipe from
 * the unit outdoors to the unit indoors, seen through the wall. `across` is each line's size and
 * place across the wall: height, depth, and whether it is round.
 */
const wallCrossing = (
	role: string,
	lines: { id: string; y: number; z?: number; size: number; tone: GlyphTone; round?: true }[],
) =>
	feature(
		'wall-crossing',
		role,
		lines.map(({ id, y, z = 0, size, tone, round }) => ({
			...(round ? cylinder(id, 'x', size, WALL, [0, y, z], tone) : box(id, [WALL, size, size], [0, y, z], tone)),
			inside: 'wall',
		})),
		FUNCTION,
	);

const buildingSection: GlyphDefinition = {
	id: 'building-section',
	level: 'G1',
	intent: 'Outdoors and indoors side by side: a ground slab, a low wall cut open, a floor slab.',
	// Thin, shallow and only as tall as the pipes that cross the wall need: it is where things stand.
	features: [
		feature(
			'ground',
			'ground outdoors',
			[box('slab', [0.46, 0.02, SECTION_DEPTH], [-0.27, GROUND_LEVEL - 0.01, 0], 'ground')],
			CONTEXT,
		),
		feature(
			'wall',
			'building wall',
			[box('section', [WALL, 0.26, SECTION_DEPTH], [0, GROUND_LEVEL + 0.11, 0], 'wall')],
			CONTEXT,
		),
		feature(
			'floor',
			'floor indoors',
			[box('slab', [0.46, 0.02, SECTION_DEPTH], [0.27, GROUND_LEVEL - 0.01, 0], 'floor')],
			CONTEXT,
		),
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
	members: [{ id: 'outdoor', glyph: 'monobloc-outdoor-unit', at: [-UNIT_X, standing(0.46), 0], scale: MEMBER_SCALE }],
	features: [
		...pipePair(
			['indoor-flow', 'indoor-return'],
			['water pipe into the building', 'water pipe out of the building'],
			['heating-flow', 'heating-return'],
			0.04,
			0.1,
			throughWall([0.1, -0.08], standing(0.46)),
			PIPE * MEMBER_SCALE,
		),
		wallCrossing(
			'water pipes passing through the wall',
			throughWall([0.1, -0.08], standing(0.46)).map((y, index) => ({
				id: index === 0 ? 'flow' : 'return',
				y,
				size: PIPE * MEMBER_SCALE,
				tone: index === 0 ? ('heating-flow' as const) : ('heating-return' as const),
				round: true as const,
			})),
		),
	],
};

const monoblocWithIndoorUnit: GlyphDefinition = {
	id: 'monobloc-with-indoor-unit',
	level: 'G3',
	from: 'outdoor-monobloc',
	intent: 'A monobloc outdoors with a hydraulic unit indoors: water pipes join the two through the wall.',
	without: ['indoor-flow', 'indoor-return'],
	members: [{ id: 'indoor', glyph: 'hydraulic-indoor-unit', at: [UNIT_X, standing(0.62), 0], scale: MEMBER_SCALE }],
};

const splitSystem: GlyphDefinition = {
	id: 'split-system',
	level: 'G3',
	from: 'building-section',
	intent: 'A split system: refrigerant lines join an outdoor unit and an indoor unit through the wall.',
	members: [
		{ id: 'outdoor', glyph: 'split-outdoor-unit', at: [-UNIT_X, standing(0.46), 0], scale: MEMBER_SCALE },
		{ id: 'indoor', glyph: 'split-indoor-unit', at: [UNIT_X, standing(0.62), 0], scale: MEMBER_SCALE },
	],
	features: [
		wallCrossing(
			'refrigerant lines passing through the wall',
			throughWall([0.1, -0.08], standing(0.46)).map((y, index) => ({
				id: index === 0 ? 'liquid' : 'gas',
				y,
				z: (index === 0 ? 0.03 : -0.03) * MEMBER_SCALE,
				size: LINE * MEMBER_SCALE,
				tone: 'refrigerant' as const,
			})),
		),
	],
};

/** The indoor monobloc unit's ducts as they come out of the wall. */
const DUCT = 0.11 * MEMBER_SCALE;

const indoorMonobloc: GlyphDefinition = {
	id: 'indoor-monobloc',
	level: 'G3',
	from: 'building-section',
	intent: 'A monobloc indoors: the refrigerant stays in the indoor unit and air ducts pass through the wall.',
	members: [{ id: 'indoor', glyph: 'indoor-monobloc-unit', at: [UNIT_X, standing(0.62), 0], scale: MEMBER_SCALE }],
	features: [
		feature(
			'outdoor-air',
			'air openings outdoors',
			[
				box('intake', [0.06, DUCT, DUCT], [-0.07, standing(0.62) + 0.03 * MEMBER_SCALE, 0.08 * MEMBER_SCALE], 'air'),
				box('exhaust', [0.06, DUCT, DUCT], [-0.07, standing(0.62) + 0.03 * MEMBER_SCALE, -0.08 * MEMBER_SCALE], 'air'),
			],
			FUNCTION,
		),
		wallCrossing(
			'air ducts passing through the wall',
			[0.08, -0.08].map((z, index) => ({
				id: index === 0 ? 'intake' : 'exhaust',
				y: standing(0.62) + 0.03 * MEMBER_SCALE,
				z: z * MEMBER_SCALE,
				size: DUCT,
				tone: 'air' as const,
			})),
		),
	],
};

const indoorInstallation: GlyphDefinition = {
	id: 'indoor-installation',
	level: 'G3',
	from: 'building-section',
	intent:
		'A heat pump installed indoors. Nothing is said about where its refrigerant circuit is or how air reaches it.',
	members: [{ id: 'indoor', glyph: 'heat-pump', at: [0.26, standing(0.5), 0], scale: MEMBER_SCALE }],
};

/** Every glyph of the family, in the order the specimen sheet lists them. */
export const HEAT_PUMP_GLYPHS: readonly GlyphDefinition[] = [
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
