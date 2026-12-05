/**
 * The workings of a heat pump, as `G4` glyphs: what a technology explainer opens. They are not
 * navigation pictures and are never laid out on the browser's stage; the family in
 * `heat-pump-glyphs.ts` stays what the reader navigates by.
 *
 * Every picture here is the same refrigerant circuit, drawn the way a textbook draws it: a
 * closed loop in one upright plane with the evaporator on the left, the compressor on the top
 * run, the condenser on the right and the expansion valve on the bottom run. Seen in heating
 * mode the refrigerant runs clockwise. What differs between pictures is where the source heat
 * comes from and which housing holds which half of the loop, and only that is a parameter.
 *
 * The technical elements (heat exchanger, compressor, valve, line) are stated once, as functions
 * that return glyph features, and feature ids are the same in every picture, so an explainer
 * names "the compressor" the same way whichever picture it shows.
 *
 * Illustrative on purpose: positions, proportions and the number of plates or fins are chosen to
 * be read, not measured from a product. Real units place the same elements differently.
 * Sources: docs/blueprint/3d/product-browser.md.
 */
import {
	box,
	cylinder,
	type FlowHeading,
	feature,
	type GlyphAxis,
	type GlyphDefinition,
	type GlyphFeature,
	type GlyphSolid,
	type GlyphTint,
	type GlyphTone,
	indicator,
	type ProfilePoint,
	prism,
} from '#lib/glyphs/glyph-definition.ts';
import type { Vec3 } from '#lib/schemas/product-composition.ts';
import {
	arrow,
	arrowHead,
	BRINE_PIPE,
	control,
	directionMarks,
	FLOW_PERIOD,
	fan,
	heatingPipes,
	housing,
	LINE,
	PIPE,
	pipePair,
} from './heat-pump-glyphs.ts';

const FUNCTION = { relevance: 'function' } as const;
const AXES: readonly GlyphAxis[] = ['x', 'y', 'z'];
/** Hundred-thousandths of a cell: flush faces stay flush whatever arithmetic placed them. */
const exact = (value: number) => Math.round(value * 1e5) / 1e5;
const within = <S extends GlyphSolid>(solid: S, holder: string | undefined): S =>
	holder ? { ...solid, inside: holder } : solid;

/** The loop's plane, its two runs and the heat exchangers' half height. */
const TOP = 0.2;
const BOTTOM = -0.2;
const EXCHANGER_HALF = 0.11;
const RADIUS = LINE / 2;
/** Heights of the water connections on a heat exchanger's side. */
const PORTS: [number, number] = [0.07, -0.07];

/** One straight stretch of pipe between two points that differ along one axis. */
function stretch(id: string, from: Vec3, to: Vec3, diameter: number, tone: GlyphTone, holder?: string): GlyphSolid {
	const index = [0, 1, 2].find((at) => from[at] !== to[at]) ?? 0;
	const at = from.map((value, axis) => exact((value + to[axis]) / 2)) as Vec3;
	return within(cylinder(id, AXES[index], diameter, exact(Math.abs(to[index] - from[index])), at, tone), holder);
}

// ── Temperature as a drawing convention ───────────────────────────────────────────────────────

/**
 * Refrigerant is drawn in its own tone everywhere, mixed with the heating tones as a convention
 * for how warm it is: towards the flow tone where it is hot (the high-pressure side), towards the
 * return tone where it is cold (the low-pressure side). Real pipes are not coloured; the shares
 * order the four states and measure nothing.
 */
export const REFRIGERANT_STATE = {
	/** Hot gas leaving the compressor. */
	hot: { tone: 'heating-flow', share: 0.65 },
	/** Condensed liquid, still warm, at high pressure. */
	warm: { tone: 'heating-flow', share: 0.35 },
	/** The cold mixture leaving the expansion valve. */
	cold: { tone: 'heating-return', share: 0.65 },
	/** Vapour leaving the evaporator, cool, at low pressure. */
	cool: { tone: 'heating-return', share: 0.35 },
} as const satisfies Record<string, GlyphTint>;
type RefrigerantState = keyof typeof REFRIGERANT_STATE;

const tinted = <S extends GlyphSolid>(solid: S, state: RefrigerantState): S => ({
	...solid,
	tint: REFRIGERANT_STATE[state],
});

// ── Authored sections ─────────────────────────────────────────────────────────────────────────

/**
 * An element that can be shown in section has a second representation, authored, not computed:
 * a feature `<id>-section` whose solids lie inside the element itself (its back half, and what
 * a cut through it shows). A picture that names the element among its `sections` hides the
 * section until the sectioned mode, which sets the element aside and shows the section in its
 * place. No clipping is done, and a still picture pays nothing for it.
 */
export const sectionOf = (id: string): string => `${id}-section`;

/**
 * Half a disc, as a prism outline on (z, x) for an upright solid: flat on the plane z = 0, round
 * towards `towards` (+1 the front half, −1 the back half). Counter-clockwise seen from above.
 */
function halfDisc(towards: 1 | -1, sides = 6): ProfilePoint[] {
	const points = Array.from({ length: sides + 1 }, (_, index): ProfilePoint => {
		const angle = -Math.PI / 2 + (index * Math.PI) / sides;
		return [exact(towards * (-1 + 2 * Math.cos(angle))), exact(Math.sin(angle))];
	});
	return towards === 1 ? points : points.reverse();
}

/** An upright half cylinder: one side of a can cut through its axis. */
const halfCan = (
	id: string,
	towards: 1 | -1,
	diameter: number,
	height: number,
	[x, y]: [number, number],
	tone: GlyphTone,
) => prism(id, 'y', halfDisc(towards), [diameter, height, diameter / 2], [x, y, exact((towards * diameter) / 4)], tone);

// ── Heat exchangers ───────────────────────────────────────────────────────────────────────────

const PLATE: Vec3 = [0.025, EXCHANGER_HALF * 2, 0.1];
/** Odd, so that both end plates are the light ones and the exchanger never shows a dark slab. */
const PLATE_COUNT = 5;
/** Half the width of a plate heat exchanger. */
const PLATE_HALF = (PLATE[0] * PLATE_COUNT) / 2;
/** A channel between two plates, seen in section: the fluid itself, inside the front half of a plate. */
const CHANNEL: Vec3 = [0.013, EXCHANGER_HALF * 2 - 0.04, PLATE[2] / 2 - 0.01];

/** Where plate `index` of `count` stands, centred at `x`. */
const plateAt = (x: number, index: number, count: number, width: number) =>
	exact(x + (index - (count - 1) / 2) * width);

/**
 * A plate heat exchanger centred at `x`: plates alternately light and dark. In section, the back
 * half of the plates and the channels between them, alternately refrigerant and the other
 * fluid, which pass each other and never mix. `fluid` is the other fluid's tone; `state` how
 * warm the refrigerant in it is drawn.
 */
function plateExchanger(
	id: string,
	role: string,
	x: number,
	holder: string,
	fluid: GlyphTone,
	state: RefrigerantState,
): GlyphFeature[] {
	const half: Vec3 = [PLATE[0], PLATE[1], PLATE[2] / 2];
	const tone = (index: number): GlyphTone => (index % 2 === 0 ? 'casing' : 'trim');
	const indices = Array.from({ length: PLATE_COUNT }, (_, index) => index);
	const at = (index: number) => plateAt(x, index, PLATE_COUNT, PLATE[0]);
	return [
		feature(
			id,
			role,
			indices.map((index) => within(box(`plate-${index + 1}`, PLATE, [at(index), 0, 0], tone(index)), holder)),
		),
		feature(
			sectionOf(id),
			`${role}, cut through: the back half of its plates`,
			indices.map((index) => within(box(`plate-${index + 1}`, half, [at(index), 0, -half[2] / 2], tone(index)), id)),
		),
		feature(
			`${id}-channels`,
			`${role}, cut through: refrigerant and ${fluid === 'casing' ? 'the source fluid' : fluid} in alternate channels`,
			indices.map((index) => {
				const channel = box(
					`channel-${index + 1}`,
					CHANNEL,
					[at(index), 0, exact(CHANNEL[2] / 2)],
					index % 2 === 0 ? 'refrigerant' : fluid,
				);
				return within(index % 2 === 0 ? tinted(channel, state) : channel, id);
			}),
			{ ...FUNCTION, motion: { kind: 'pulse', depth: 0.35, period: 1.6 } },
		),
	];
}

/** Fins of a finned coil: thin, with air gaps between them. */
const FIN: Vec3 = [0.007, EXCHANGER_HALF * 2, 0.05];
/** The end plates a coil's tubes are held by. */
const TUBE_SHEET: Vec3 = [0.02, EXCHANGER_HALF * 2, 0.06];
const BEND = { diameter: 0.016, length: 0.08 } as const;

/**
 * A finned coil centred at `x`, `width` wide: thin fins between two tube sheets. Air passes
 * between the fins; refrigerant runs in tubes through them, and the tubes' return bends show
 * outside the sheet facing the reader.
 */
function finnedCoil(id: string, role: string, x: number, width: number, fins: number, holder: string): GlyphFeature {
	const sheets = [exact(x - width / 2 + TUBE_SHEET[0] / 2), exact(x + width / 2 - TUBE_SHEET[0] / 2)];
	const span = width - 2 * TUBE_SHEET[0];
	const pitch = span / fins;
	return feature(id, role, [
		...sheets.map((at, index) => within(box(`sheet-${index + 1}`, TUBE_SHEET, [at, 0, 0], 'trim'), holder)),
		...Array.from({ length: fins }, (_, index) =>
			within(
				box(`fin-${index + 1}`, FIN, [exact(sheets[0] + TUBE_SHEET[0] / 2 + pitch * (index + 0.5)), 0, 0], 'casing'),
				holder,
			),
		),
		...[-1, 1].map((side, index) =>
			within(
				tinted(
					cylinder(
						`bend-${index + 1}`,
						'y',
						BEND.diameter,
						BEND.length,
						[exact(sheets[1] + TUBE_SHEET[0] / 2 + BEND.diameter / 2), 0, exact(side * 0.017)],
						'refrigerant',
					),
					'cool',
				),
				holder,
			),
		),
	]);
}

const COMPRESSOR = { diameter: 0.15, height: 0.16 } as const;
const COMPRESSOR_HALF = COMPRESSOR.diameter / 2;
const HUM = { kind: 'pulse', depth: 0.45, period: 1.2 } as const;

/**
 * A hermetic compressor on the top run at `x`: an upright can with its cap and foot, which hums
 * while it runs. In section: the back half of the can, the electric motor below and the
 * compression stage above it, where the vapour is squeezed. Drawn as a generic stack; scroll,
 * rotary and piston compressors arrange it differently.
 */
function compressor(x: number, holder: string): GlyphFeature[] {
	const top = exact(TOP + COMPRESSOR.height / 2);
	const bottom = exact(TOP - COMPRESSOR.height / 2);
	const cut = (solid: GlyphSolid) => within(solid, 'compressor');
	const z = (depth: number) => exact(depth / 2 + 0.003);
	return [
		feature(
			'compressor',
			'compressor',
			[within(cylinder('can', 'y', COMPRESSOR.diameter, COMPRESSOR.height, [x, TOP, 0], 'trim'), holder)],
			{ motion: HUM },
		),
		feature(
			'compressor-mount',
			'compressor: cap and foot',
			[
				within(cylinder('cap', 'y', 0.09, 0.024, [x, exact(top + 0.012), 0], 'casing'), holder),
				within(box('foot', [0.16, 0.014, 0.16], [x, exact(bottom - 0.007), 0], 'casing'), holder),
			],
			{ motion: HUM },
		),
		feature('compressor-section', 'compressor, cut through: the back half of the can', [
			cut(halfCan('can', -1, COMPRESSOR.diameter, COMPRESSOR.height, [x, TOP], 'trim')),
		]),
		feature(
			'compressor-mechanism',
			'compressor, cut through: motor and compression stage',
			[
				cut(box('motor', [0.11, 0.07, 0.045], [x, exact(bottom + 0.045), z(0.045)], 'casing')),
				cut(box('shaft', [0.016, 0.022, 0.016], [x, exact(bottom + 0.091), z(0.016)], 'trim')),
				cut(box('stage', [0.11, 0.014, 0.045], [x, exact(top - 0.049), z(0.045)], 'casing')),
				cut(tinted(box('chamber', [0.07, 0.018, 0.04], [x, exact(top - 0.033), z(0.04)], 'refrigerant'), 'hot')),
				cut(box('head', [0.11, 0.012, 0.045], [x, exact(top - 0.018), z(0.045)], 'casing')),
			],
			{ ...FUNCTION, motion: { kind: 'pulse', depth: 0.5, period: 0.6 } },
		),
	];
}

/** The navigation glyphs' open fan with the motor that turns it, behind the housing face. */
function motorFan(x: number, y: number, front: number, holder: string): GlyphFeature {
	const stated = fan(x, y, front, true);
	// Behind the face, round about the fan's own axis, so turning the feature leaves it where it is.
	const motor = within(cylinder('motor', 'z', 0.07, 0.04, [x, y, exact(front - 0.02)], 'trim'), holder);
	return { ...stated, solids: [...stated.solids, motor] };
}

const VALVE_HALF = 0.05;

/**
 * An expansion valve on the bottom run at `x`: two wedges meeting at a point, the narrowing the
 * liquid is forced through, and above it the needle and the head that set how far it is open.
 * Whether the head is thermostatic or electronic varies by product.
 */
const expansionValve = (x: number, holder: string): GlyphFeature =>
	feature(
		'expansion-valve',
		'expansion valve',
		[
			within(
				prism(
					'inlet',
					'z',
					[
						[1, -1],
						[1, 1],
						[-1, 0],
					],
					[VALVE_HALF, 0.07, 0.05],
					[exact(x + VALVE_HALF / 2), BOTTOM, 0],
					'trim',
				),
				holder,
			),
			within(
				prism(
					'outlet',
					'z',
					[
						[-1, -1],
						[1, 0],
						[-1, 1],
					],
					[VALVE_HALF, 0.07, 0.05],
					[exact(x - VALVE_HALF / 2), BOTTOM, 0],
					'trim',
				),
				holder,
			),
			within(box('needle', [0.01, 0.028, 0.01], [x, exact(BOTTOM + 0.035 + 0.014), 0], 'trim'), holder),
			within(cylinder('head', 'y', 0.045, 0.026, [x, exact(BOTTOM + 0.035 + 0.028 + 0.013), 0], 'casing'), holder),
		],
		{ motion: { kind: 'pulse', depth: 0.4, period: 0.9 } },
	);

/** Where a direction mark lies: just in front of the line it marks. */
const MARK_Z = RADIUS + 0.007;
const MARK = { width: 0.044, length: 0.04 } as const;

interface Mark {
	id: string;
	heading: FlowHeading;
	/** The middle of the mark, on the line's own axis. */
	at: [number, number];
	holder: string;
}

/** Direction marks on a refrigerant line, taking turns in the order the refrigerant passes them. */
function lineFlow(id: string, role: string, marks: readonly Mark[]): GlyphFeature {
	return indicator(
		id,
		role,
		marks.map((mark) => {
			const axis = mark.heading[1] as GlyphAxis;
			const direction = mark.heading[0] === '+' ? 1 : -1;
			const tip: Vec3 = [mark.at[0], mark.at[1], MARK_Z];
			tip[axis === 'x' ? 0 : 1] = exact(tip[axis === 'x' ? 0 : 1] + (direction * MARK.length) / 2);
			return within(arrowHead(mark.id, axis, direction, tip, 'z', 'trim', MARK.width, MARK.length), mark.holder);
		}),
		{
			relevance: 'support',
			// Short enough that a mark never reaches the element its line ends at.
			motion: { kind: 'flow', along: marks.map((mark) => mark.heading), travel: 0.03, period: FLOW_PERIOD },
		},
	);
}

/** Where the loop's four elements stand along x, and which housing holds each side of it. */
interface LoopPlan {
	evaporatorPort: number;
	compressor: number;
	condenser: number;
	/** The housing the evaporator, compressor and valve are in, and the one the condenser is in. */
	holders: [string, string];
	/**
	 * Where the two long runs change what they are inside, left to right: each x is a boundary, and
	 * the entry after it names what the run is inside from there (nothing between housings).
	 */
	crossing?: readonly { from: number; inside?: string }[];
}

/** One horizontal run cut where it changes what it is inside. */
function run(
	id: string,
	y: number,
	from: number,
	to: number,
	plan: LoopPlan,
	startsIn: string,
	state: RefrigerantState,
): GlyphSolid[] {
	const cuts = (plan.crossing ?? []).filter((cut) => cut.from > from && cut.from < to);
	const edges = [from, ...cuts.map((cut) => cut.from), to];
	const holders = [startsIn, ...cuts.map((cut) => cut.inside)];
	return edges
		.slice(0, -1)
		.map((edge, index) =>
			tinted(
				stretch(
					edges.length === 2 ? id : `${id}-${index + 1}`,
					[edge, y, 0],
					[edges[index + 1], y, 0],
					LINE,
					'refrigerant',
					holders[index],
				),
				state,
			),
		);
}

/**
 * The four refrigerant lines and their direction marks, clockwise from the evaporator: suction
 * (cold vapour to the compressor), discharge (hot gas to the condenser), liquid (to the valve),
 * and the expanded mix back to the evaporator.
 */
function refrigerantLoop(plan: LoopPlan): GlyphFeature[] {
	const { evaporatorPort: e, compressor: c, condenser: d } = plan;
	const [cold, warm] = plan.holders;
	const line = (id: string, role: string, solids: GlyphSolid[]) => feature(id, role, solids, FUNCTION);
	const middle = (a: number, b: number) => exact((a + b) / 2);
	// On a run that crosses a wall the mark lies in the condenser's housing, where there is room for it.
	const lastEdge = (from: number) => plan.crossing?.at(-1)?.from ?? from;
	const dischargeStart = lastEdge(c + COMPRESSOR_HALF);
	const liquidStart = lastEdge(c + VALVE_HALF);
	return [
		line('suction-line', 'suction line: cold vapour to the compressor', [
			tinted(stretch('rise', [e, EXCHANGER_HALF, 0], [e, TOP + RADIUS, 0], LINE, 'refrigerant', cold), 'cool'),
			tinted(stretch('along', [e + RADIUS, TOP, 0], [c - COMPRESSOR_HALF, TOP, 0], LINE, 'refrigerant', cold), 'cool'),
		]),
		line('discharge-line', 'discharge line: hot gas to the condenser', [
			...run('along', TOP, c + COMPRESSOR_HALF, d - RADIUS, plan, cold, 'hot'),
			tinted(stretch('fall', [d, TOP + RADIUS, 0], [d, EXCHANGER_HALF, 0], LINE, 'refrigerant', warm), 'hot'),
		]),
		line('liquid-line', 'liquid line: condensed refrigerant to the expansion valve', [
			tinted(stretch('fall', [d, -EXCHANGER_HALF, 0], [d, BOTTOM - RADIUS, 0], LINE, 'refrigerant', warm), 'warm'),
			...run('along', BOTTOM, c + VALVE_HALF, d - RADIUS, plan, cold, 'warm'),
		]),
		line('expansion-line', 'expanded refrigerant back to the evaporator', [
			tinted(stretch('along', [e + RADIUS, BOTTOM, 0], [c - VALVE_HALF, BOTTOM, 0], LINE, 'refrigerant', cold), 'cold'),
			tinted(stretch('rise', [e, BOTTOM - RADIUS, 0], [e, -EXCHANGER_HALF, 0], LINE, 'refrigerant', cold), 'cold'),
		]),
		lineFlow('suction-flow', 'vapour drawn to the compressor', [
			{ id: 'rising', heading: '+y', at: [e, middle(EXCHANGER_HALF, TOP)], holder: cold },
			{ id: 'along', heading: '+x', at: [middle(e + RADIUS, c - COMPRESSOR_HALF), TOP], holder: cold },
		]),
		lineFlow('discharge-flow', 'hot gas pushed to the condenser', [
			{ id: 'along', heading: '+x', at: [middle(dischargeStart, d - RADIUS), TOP], holder: warm },
			{ id: 'falling', heading: '-y', at: [d, middle(EXCHANGER_HALF, TOP)], holder: warm },
		]),
		lineFlow('liquid-flow', 'liquid running to the expansion valve', [
			{ id: 'falling', heading: '-y', at: [d, middle(-EXCHANGER_HALF, BOTTOM)], holder: warm },
			{ id: 'along', heading: '-x', at: [middle(liquidStart, d - RADIUS), BOTTOM], holder: warm },
		]),
		lineFlow('expansion-flow', 'cold mix returning to the evaporator', [
			{ id: 'along', heading: '-x', at: [middle(e + RADIUS, c - VALVE_HALF), BOTTOM], holder: cold },
			{ id: 'rising', heading: '+y', at: [e, middle(-EXCHANGER_HALF, BOTTOM)], holder: cold },
		]),
	];
}

/** A union on a pipe where it leaves its housing: what a hydraulic connection is made with. */
const FITTING = { length: 0.024, over: 1.3 } as const;

/**
 * The short stretches from a heat exchanger's side to the inside of its housing face at `face`,
 * each ending in a fitting at the face.
 */
function connections(
	id: string,
	role: string,
	from: number,
	face: number,
	diameter: number,
	tones: [GlyphTone, GlyphTone],
	holder: string,
): GlyphFeature {
	const towards = Math.sign(face - from);
	const joint = exact(face - towards * FITTING.length);
	return feature(
		id,
		role,
		PORTS.flatMap((y, index) => {
			const name = index === 0 ? 'upper' : 'lower';
			return [
				stretch(name, [from, y, 0], [joint, y, 0], diameter, tones[index], holder),
				stretch(`${name}-fitting`, [joint, y, 0], [face, y, 0], exact(diameter * FITTING.over), 'trim', holder),
			];
		}),
		FUNCTION,
	);
}

/** Where a heat pump takes its heat from, as far as the workings show it. */
export type HeatSource = 'unspecified' | 'air' | 'ducted-air' | 'brine' | 'groundwater';

/** Whether the source is outdoor air, brought to the unit directly or through ducts. */
export const airborne = (source: HeatSource): boolean => source === 'air' || source === 'ducted-air';

const SOURCE_ROLE: Record<Exclude<HeatSource, 'unspecified' | 'air' | 'ducted-air'>, string> = {
	brine: 'brine',
	groundwater: 'groundwater',
};

const DUCT: Vec3 = [0, 0.1, 0.12];
const WALL_FACE = -0.44;
const WALL_DEPTH = 0.05;
/** Heights of the two ducts: outdoor air in through the upper one, out through the lower. */
const DUCT_HEIGHTS = [0.15, -0.13] as const;

/** The wall beside an indoor unit and the two air ducts through it, from the housing's left face at `-half`. */
function ducts(half: number): GlyphFeature[] {
	const run = (index: number) => {
		const y = DUCT_HEIGHTS[index];
		const name = index === 0 ? 'intake' : 'exhaust';
		return [
			box(name, [exact(-half - WALL_FACE), DUCT[1], DUCT[2]], [exact((WALL_FACE - half) / 2), y, 0], 'air'),
			within(
				box(`${name}-through`, [WALL_DEPTH, DUCT[1], DUCT[2]], [exact(WALL_FACE - WALL_DEPTH / 2), y, 0], 'air'),
				'wall',
			),
		];
	};
	const middle = exact((WALL_FACE - half) / 2);
	return [
		feature(
			'wall',
			'building wall',
			[box('wall', [WALL_DEPTH, 0.62, 0.4], [exact(WALL_FACE - WALL_DEPTH / 2), 0.02, 0], 'wall')],
			{ relevance: 'context' },
		),
		feature('air-ducts', 'air ducts: outdoor air in through the wall and out again', [...run(0), ...run(1)], FUNCTION),
		indicator(
			'duct-flow',
			'outdoor air drawn in and blown out again',
			DUCT_HEIGHTS.map((y, index) =>
				arrowHead(
					index === 0 ? 'in' : 'out',
					'x',
					index === 0 ? 1 : -1,
					[exact(middle + (index === 0 ? 0.02 : -0.02)), y, exact(DUCT[2] / 2 + 0.008)],
					'z',
					'trim',
					0.05,
					0.04,
				),
			),
			{ relevance: 'support', motion: { kind: 'flow', along: ['+x', '-x'], travel: 0.03, period: FLOW_PERIOD } },
		),
	];
}

/**
 * A heat pump in one housing: the whole loop, the source on the left, heating water on the right.
 * Indoors (`ducted-air`) the outdoor air reaches it through two ducts in the wall beside it.
 */
function monoblocWorkings(source: HeatSource): GlyphFeature[] {
	const air = airborne(source);
	// Narrow enough to leave the heating pipes room for their direction marks to travel.
	const half = air ? 0.37 : 0.36;
	const plan: LoopPlan = air
		? { evaporatorPort: -0.14, compressor: 0.08, condenser: 0.27, holders: ['housing', 'housing'] }
		: { evaporatorPort: -0.24, compressor: 0, condenser: 0.24, holders: ['housing', 'housing'] };
	const reach = exact(0.5 - half);
	const features: GlyphFeature[] = [
		...housing([half * 2, 0.62, 0.3], [0, 0.02, 0], source === 'air' ? 'rails' : 'plinth'),
		...(air
			? [
					finnedCoil(
						'evaporator',
						'evaporator: a finned coil the outdoor air passes through',
						-0.24,
						0.22,
						9,
						'housing',
					),
				]
			: plateExchanger(
					'evaporator',
					'evaporator: a plate heat exchanger',
					plan.evaporatorPort,
					'housing',
					source === 'brine' || source === 'groundwater' ? source : 'casing',
					'cold',
				)),
		...compressor(plan.compressor, 'housing'),
		...plateExchanger(
			'condenser',
			'condenser: a plate heat exchanger',
			plan.condenser,
			'housing',
			'heating-flow',
			'hot',
		),
		expansionValve(plan.compressor, 'housing'),
		...refrigerantLoop(plan),
		connections(
			'heating-connections',
			'heating water through the condenser',
			plan.condenser + PLATE_HALF,
			half,
			PIPE,
			['heating-flow', 'heating-return'],
			'housing',
		),
		...heatingPipes(half, PORTS, reach),
	];
	if (source === 'ducted-air') {
		features.push(motorFan(-0.22, 0, 0.15, 'housing'), ...ducts(half), ...control(0.25, 0.24, 0.15));
	} else if (air) {
		features.push(
			motorFan(-0.22, 0, 0.15, 'housing'),
			indicator(
				'airflow',
				'outdoor air drawn through the evaporator',
				[
					...arrow('near', 'z', -1, [-0.3, 0, 0.265], 'y', 'air'),
					...arrow('far', 'z', -1, [-0.14, 0, 0.265], 'y', 'air'),
				],
				{ motion: { kind: 'flow', along: ['-z', '-z'], travel: 0.1, period: FLOW_PERIOD } },
			),
			...control(0.25, 0.24, 0.15),
		);
	} else if (source === 'unspecified') {
		features.push(
			indicator(
				'source-heat',
				'heat arriving from the source, whichever it is',
				[
					arrowHead('head', 'x', 1, [-half - 0.03, 0, 0], 'z', 'trim'),
					box('shaft', [0.04, 0.04, 0.012], [exact(-half - 0.12), 0, 0], 'trim'),
				],
				{ motion: { kind: 'flow', along: ['+x'], travel: 0.04, period: FLOW_PERIOD } },
			),
		);
	} else if (source === 'brine' || source === 'groundwater') {
		const tone = source;
		features.push(
			connections(
				'source-connections',
				`${SOURCE_ROLE[source]} through the evaporator`,
				-half,
				plan.evaporatorPort - PLATE_HALF,
				BRINE_PIPE,
				[tone, tone],
				'housing',
			),
			...pipePair(
				['source-supply', 'source-return'],
				[`${SOURCE_ROLE[source]} arriving from the source`, `${SOURCE_ROLE[source]} returning to the source`],
				[tone, tone],
				-half,
				-reach,
				PORTS,
				BRINE_PIPE,
			),
			directionMarks(
				'source-direction',
				`${SOURCE_ROLE[source]} arriving and returning`,
				-half,
				-reach,
				PORTS,
				[false, true],
				BRINE_PIPE,
			),
		);
	}
	return features;
}

/** A unit's housing features under that unit's name, so two units can stand in one picture. */
const unitHousing = (unit: 'outdoor' | 'indoor', size: Vec3, at: Vec3, base: 'plinth' | 'rails'): GlyphFeature[] =>
	housing(size, at, base).map((part) => ({ ...part, id: `${unit}-${part.id}`, role: `${unit} unit ${part.role}` }));

/**
 * A split heat pump: the loop divided between an outdoor unit (evaporator, fan, compressor,
 * expansion valve) and an indoor unit (condenser), joined by two refrigerant lines through the wall.
 */
function splitWorkings(): GlyphFeature[] {
	const [outdoor, indoor] = ['outdoor-housing', 'indoor-housing'];
	const plan: LoopPlan = {
		evaporatorPort: -0.25,
		compressor: -0.1,
		condenser: 0.35,
		holders: [outdoor, indoor],
		crossing: [{ from: -0.02 }, { from: 0.07, inside: 'wall' }, { from: 0.13 }, { from: 0.22, inside: indoor }],
	};
	return [
		...unitHousing('outdoor', [0.46, 0.62, 0.3], [-0.25, 0.02, 0], 'rails'),
		...unitHousing('indoor', [0.26, 0.62, 0.3], [0.35, 0.02, 0], 'plinth'),
		feature('wall', 'building wall', [box('wall', [0.06, 0.62, 0.4], [0.1, 0.02, 0], 'wall')], {
			relevance: 'context',
		}),
		finnedCoil('evaporator', 'evaporator: a finned coil the outdoor air passes through', -0.35, 0.22, 9, outdoor),
		motorFan(-0.32, 0, 0.15, outdoor),
		indicator(
			'airflow',
			'outdoor air drawn through the evaporator',
			[...arrow('near', 'z', -1, [-0.34, 0, 0.22], 'y', 'air'), ...arrow('far', 'z', -1, [-0.22, 0, 0.22], 'y', 'air')],
			{ motion: { kind: 'flow', along: ['-z', '-z'], travel: 0.1, period: FLOW_PERIOD } },
		),
		...compressor(plan.compressor, outdoor),
		expansionValve(plan.compressor, outdoor),
		...plateExchanger('condenser', 'condenser: a plate heat exchanger', plan.condenser, indoor, 'heating-flow', 'hot'),
		...refrigerantLoop(plan),
		// The heating water leaves the indoor unit towards the room, not through the wall.
		feature(
			'heating-connections',
			'heating water through the condenser',
			PORTS.flatMap((y, index) => {
				const name = index === 0 ? 'upper' : 'lower';
				const joint = exact(0.15 - FITTING.length);
				return [
					stretch(
						name,
						[plan.condenser, y, PLATE[2] / 2],
						[plan.condenser, y, joint],
						PIPE,
						index === 0 ? 'heating-flow' : 'heating-return',
						indoor,
					),
					stretch(
						`${name}-fitting`,
						[plan.condenser, y, joint],
						[plan.condenser, y, 0.15],
						exact(PIPE * FITTING.over),
						'trim',
						indoor,
					),
				];
			}),
			FUNCTION,
		),
		...(['heating-flow', 'heating-return'] as const).map((tone, index) =>
			feature(
				tone,
				index === 0 ? 'heating flow' : 'heating return',
				[stretch('pipe', [plan.condenser, PORTS[index], 0.15], [plan.condenser, PORTS[index], 0.3], PIPE, tone)],
				FUNCTION,
			),
		),
		indicator(
			'heating-direction',
			'heating water leaving and returning',
			PORTS.map((y, index) =>
				arrowHead(
					index === 0 ? 'first' : 'second',
					'z',
					index === 0 ? 1 : -1,
					[plan.condenser, exact(y + PIPE / 2 + 0.006), exact(0.225 + (index === 0 ? 0.025 : -0.025))],
					'y',
					'trim',
					PIPE,
					0.05,
				),
			),
			{ relevance: 'support', motion: { kind: 'flow', along: ['+z', '-z'], travel: 0.06, period: FLOW_PERIOD } },
		),
	];
}

const workings = (id: string, intent: string, features: GlyphFeature[]): GlyphDefinition => ({
	id,
	level: 'G4',
	intent,
	features,
});

/** Every workings glyph of the family, in the order the laboratory lists them. */
export const HEAT_PUMP_WORKINGS: readonly GlyphDefinition[] = [
	workings(
		'heat-pump-workings',
		'The refrigerant circuit every heat pump has: evaporator, compressor, condenser and expansion valve in one loop, with no heat source implied.',
		monoblocWorkings('unspecified'),
	),
	workings(
		'air-source-workings',
		'The circuit with outdoor air as its source: a fan draws air through a finned evaporator.',
		monoblocWorkings('air'),
	),
	workings(
		'brine-source-workings',
		'The circuit with brine from the ground as its source: the evaporator is a plate heat exchanger the brine passes through.',
		monoblocWorkings('brine'),
	),
	workings(
		'groundwater-source-workings',
		'The circuit with groundwater as its source: the evaporator is a plate heat exchanger the water passes through.',
		monoblocWorkings('groundwater'),
	),
	workings(
		'indoor-monobloc-workings',
		'The circuit in a monobloc that stands indoors: outdoor air reaches its finned evaporator through two ducts in the wall.',
		monoblocWorkings('ducted-air'),
	),
	workings(
		'split-workings',
		'The circuit divided between two units: refrigerant lines, not water pipes, cross the wall.',
		splitWorkings(),
	),
];
