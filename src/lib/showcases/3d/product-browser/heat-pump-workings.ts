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
	type GlyphTone,
	indicator,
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

/** Plates standing side by side along x, alternately light and dark: what a heat exchanger is made of. */
function plates(count: number, [width, height, depth]: Vec3, [x, y, z]: Vec3, holder: string): GlyphSolid[] {
	return Array.from({ length: count }, (_, index) =>
		within(
			box(
				`plate-${index + 1}`,
				[width, height, depth],
				[exact(x + (index - (count - 1) / 2) * width), y, z],
				index % 2 === 0 ? 'casing' : 'trim',
			),
			holder,
		),
	);
}

const PLATE: Vec3 = [0.018, EXCHANGER_HALF * 2, 0.1];
/** Odd, so that both end plates are the light ones and the exchanger never shows a dark slab. */
const PLATE_COUNT = 7;
/** Half the width of a plate heat exchanger. */
const PLATE_HALF = (PLATE[0] * PLATE_COUNT) / 2;
const FIN: Vec3 = [0.02, EXCHANGER_HALF * 2, 0.05];

/** A plate heat exchanger centred at `x`: two fluids pass each other in alternate gaps and never mix. */
const plateExchanger = (id: string, role: string, x: number, holder: string): GlyphFeature =>
	feature(id, role, plates(PLATE_COUNT, PLATE, [x, 0, 0], holder));

/** A finned coil centred at `x`, `fins` wide: air passes between the fins, refrigerant inside the tubes. */
const finnedCoil = (id: string, role: string, x: number, fins: number, holder: string): GlyphFeature =>
	feature(id, role, plates(fins, FIN, [x, 0, 0], holder));

const COMPRESSOR = { diameter: 0.15, height: 0.16 } as const;
const COMPRESSOR_HALF = COMPRESSOR.diameter / 2;

/** A hermetic compressor on the top run at `x`: an upright can with its cap and foot. It hums while it runs. */
const compressor = (x: number, holder: string): GlyphFeature =>
	feature(
		'compressor',
		'compressor',
		[
			within(cylinder('can', 'y', COMPRESSOR.diameter, COMPRESSOR.height, [x, TOP, 0], 'trim'), holder),
			within(cylinder('cap', 'y', 0.09, 0.024, [x, exact(TOP + COMPRESSOR.height / 2 + 0.012), 0], 'casing'), holder),
			within(box('foot', [0.16, 0.014, 0.16], [x, exact(TOP - COMPRESSOR.height / 2 - 0.007), 0], 'casing'), holder),
		],
		{ motion: { kind: 'pulse', depth: 0.45, period: 1.2 } },
	);

const VALVE_HALF = 0.05;

/** An expansion valve on the bottom run at `x`: two wedges meeting at a point, the narrowing the liquid is forced through. */
const expansionValve = (x: number, holder: string): GlyphFeature =>
	feature('expansion-valve', 'expansion valve', [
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
	]);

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
function run(id: string, y: number, from: number, to: number, plan: LoopPlan, startsIn: string): GlyphSolid[] {
	const cuts = (plan.crossing ?? []).filter((cut) => cut.from > from && cut.from < to);
	const edges = [from, ...cuts.map((cut) => cut.from), to];
	const holders = [startsIn, ...cuts.map((cut) => cut.inside)];
	return edges
		.slice(0, -1)
		.map((edge, index) =>
			stretch(
				edges.length === 2 ? id : `${id}-${index + 1}`,
				[edge, y, 0],
				[edges[index + 1], y, 0],
				LINE,
				'refrigerant',
				holders[index],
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
			stretch('rise', [e, EXCHANGER_HALF, 0], [e, TOP + RADIUS, 0], LINE, 'refrigerant', cold),
			stretch('along', [e + RADIUS, TOP, 0], [c - COMPRESSOR_HALF, TOP, 0], LINE, 'refrigerant', cold),
		]),
		line('discharge-line', 'discharge line: hot gas to the condenser', [
			...run('along', TOP, c + COMPRESSOR_HALF, d - RADIUS, plan, cold),
			stretch('fall', [d, TOP + RADIUS, 0], [d, EXCHANGER_HALF, 0], LINE, 'refrigerant', warm),
		]),
		line('liquid-line', 'liquid line: condensed refrigerant to the expansion valve', [
			stretch('fall', [d, -EXCHANGER_HALF, 0], [d, BOTTOM - RADIUS, 0], LINE, 'refrigerant', warm),
			...run('along', BOTTOM, c + VALVE_HALF, d - RADIUS, plan, cold),
		]),
		line('expansion-line', 'expanded refrigerant back to the evaporator', [
			stretch('along', [e + RADIUS, BOTTOM, 0], [c - VALVE_HALF, BOTTOM, 0], LINE, 'refrigerant', cold),
			stretch('rise', [e, BOTTOM - RADIUS, 0], [e, -EXCHANGER_HALF, 0], LINE, 'refrigerant', cold),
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

/** The short stretches from a heat exchanger's side to the inside of its housing face at `face`. */
const connections = (
	id: string,
	role: string,
	from: number,
	face: number,
	diameter: number,
	tones: [GlyphTone, GlyphTone],
	holder: string,
): GlyphFeature =>
	feature(
		id,
		role,
		PORTS.map((y, index) =>
			stretch(index === 0 ? 'upper' : 'lower', [from, y, 0], [face, y, 0], diameter, tones[index], holder),
		),
		FUNCTION,
	);

/** Where a heat pump takes its heat from, as far as the workings show it. */
export type HeatSource = 'unspecified' | 'air' | 'brine' | 'groundwater';

const SOURCE_ROLE: Record<Exclude<HeatSource, 'unspecified' | 'air'>, string> = {
	brine: 'brine',
	groundwater: 'groundwater',
};

/** A heat pump in one housing: the whole loop, the source on the left, heating water on the right. */
function monoblocWorkings(source: HeatSource): GlyphFeature[] {
	const air = source === 'air';
	// Narrow enough to leave the heating pipes room for their direction marks to travel.
	const half = air ? 0.37 : 0.36;
	const plan: LoopPlan = air
		? { evaporatorPort: -0.145, compressor: 0.08, condenser: 0.29, holders: ['housing', 'housing'] }
		: { evaporatorPort: -0.24, compressor: 0, condenser: 0.24, holders: ['housing', 'housing'] };
	const reach = exact(0.5 - half);
	const features: GlyphFeature[] = [
		...housing([half * 2, 0.62, 0.3], [0, 0.02, 0], air ? 'rails' : 'plinth'),
		air
			? finnedCoil('evaporator', 'evaporator: a finned coil the outdoor air passes through', -0.24, 11, 'housing')
			: plateExchanger('evaporator', 'evaporator: a plate heat exchanger', plan.evaporatorPort, 'housing'),
		compressor(plan.compressor, 'housing'),
		plateExchanger('condenser', 'condenser: a plate heat exchanger', plan.condenser, 'housing'),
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
	if (air) {
		features.push(
			fan(-0.22, 0, 0.15, true),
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
	} else {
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
		evaporatorPort: -0.265,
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
		finnedCoil('evaporator', 'evaporator: a finned coil the outdoor air passes through', -0.35, 11, outdoor),
		fan(-0.32, 0, 0.15, true),
		indicator(
			'airflow',
			'outdoor air drawn through the evaporator',
			[...arrow('near', 'z', -1, [-0.34, 0, 0.22], 'y', 'air'), ...arrow('far', 'z', -1, [-0.22, 0, 0.22], 'y', 'air')],
			{ motion: { kind: 'flow', along: ['-z', '-z'], travel: 0.1, period: FLOW_PERIOD } },
		),
		compressor(plan.compressor, outdoor),
		expansionValve(plan.compressor, outdoor),
		plateExchanger('condenser', 'condenser: a plate heat exchanger', plan.condenser, indoor),
		...refrigerantLoop(plan),
		// The heating water leaves the indoor unit towards the room, not through the wall.
		feature(
			'heating-connections',
			'heating water through the condenser',
			PORTS.map((y, index) =>
				stretch(
					index === 0 ? 'upper' : 'lower',
					[plan.condenser, y, PLATE[2] / 2],
					[plan.condenser, y, 0.15],
					PIPE,
					index === 0 ? 'heating-flow' : 'heating-return',
					indoor,
				),
			),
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
		'split-workings',
		'The circuit divided between two units: refrigerant lines, not water pipes, cross the wall.',
		splitWorkings(),
	),
];
