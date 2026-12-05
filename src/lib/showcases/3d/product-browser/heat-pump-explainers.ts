/**
 * The technology explainers of the heat pump hierarchy: one per product class, named by the
 * class id it explains. A class knows nothing of its explainer (`heat-pump-taxonomy.ts` is
 * untouched); the relation is stated here, and a test holds that every class has exactly one.
 *
 * What is said follows how well the class's meaning is established. A settled class with a
 * refrigerant circuit of its own gets the workings and the operating sequence. A provisional or
 * unresolved class gets its own navigation glyph, its qualification and only what the working
 * reading supports: nothing is invented to fill a section.
 *
 * Text is English, like a glyph's `intent`: reference content, not interface copy. Statements of
 * principle were checked against the references on 2026-12-05 (docs/blueprint/3d/product-browser.md,
 * "Technology explainers"). Nothing here sizes, rates or certifies a product.
 */

import type {
	ExplainerConvention,
	ExplainerElement,
	ExplainerReference,
	ExplainerSection,
	MediumCondition,
	OperatingStep,
	TechnologyExplainer,
} from '#lib/explainers/technology-explainer.ts';
import type { Vec3 } from '#lib/schemas/product-composition.ts';
import { HEAT_PUMP_CLASSES } from './heat-pump-taxonomy.ts';
import { airborne, type HeatSource, REFRIGERANT_STATE } from './heat-pump-workings.ts';

const A2W = 'heat-pump/air-to-water';

const IEA: ExplainerReference = {
	title: 'How does a heat pump work?',
	publisher: 'IEA Technology Collaboration Programme on Heat Pumping Technologies',
	url: 'https://heatpumpingtechnologies.org/articles/heat-pump-work/',
};
const BCCAMPUS: ExplainerReference = {
	title: 'The Refrigeration Cycle (Plumbing Apprenticeship, Block G)',
	publisher: 'BCcampus Open Publishing',
	url: 'https://opentextbc.ca/plumbing3g/chapter/the-refrigeration-cycle/',
};
const VAILLANT: ExplainerReference = {
	title: 'Monoblock or split heat pump?',
	publisher: 'Vaillant',
	url: 'https://www.vaillant.com/en/advice/understand-technology/heat-pumps/mono-vs-split/',
};
const DIMPLEX: ExplainerReference = {
	title: 'The difference between monobloc and split system air source heat pumps',
	publisher: 'Dimplex',
	url: 'https://www.dimplex.co.uk/en-gb/news/difference-between-monobloc-and-split-system-air-source-heat-pumps',
};
const WOLF_TYPES: ExplainerReference = {
	title: 'Types of heat pumps',
	publisher: 'Wolf',
	url: 'https://wolf.eu/en-de/advisor/types-of-heat-pumps',
};
const WOLF_MONOBLOC: ExplainerReference = {
	title: 'Heat pump: monoblock or split?',
	publisher: 'Wolf',
	url: 'https://www.wolf.eu/en-de/advisor/heat-pump-monoblock-or-split',
};
const CYCLE = [IEA, BCCAMPUS];

// ── The refrigerant circuit: elements and operating sequence, stated once ─────────────────────

const SOURCE_FEATURES: Record<HeatSource, { element: ExplainerElement; moving: string[] }> = {
	unspecified: {
		element: {
			id: 'heat-source',
			label: 'Heat source',
			description:
				'Heat arriving from the source. At this level no source is implied: it may be outdoor air, the ground or groundwater.',
			features: ['source-heat'],
			apart: [-0.1, 0, 0],
		},
		moving: ['source-heat'],
	},
	air: {
		element: {
			id: 'fan',
			label: 'Fan',
			description:
				'Draws outdoor air through the evaporator. It moves air; the air itself is the heat source, even when it feels cold.',
			features: ['fan', 'airflow'],
			apart: [0, 0, 0.14],
		},
		moving: ['fan', 'airflow'],
	},
	'ducted-air': {
		element: {
			id: 'fan',
			label: 'Fan and air ducts',
			description:
				'The fan draws outdoor air in through the upper duct, through the evaporator, and blows it out through the lower one. Only air crosses the wall.',
			// The ducts pass through the wall, so the exploded picture leaves them, and the fan, in place.
			features: ['fan', 'air-ducts', 'duct-flow'],
		},
		moving: ['fan', 'duct-flow'],
	},
	brine: {
		element: {
			id: 'heat-source',
			label: 'Brine circuit',
			description:
				'A closed circuit of brine that runs through the ground, takes up heat there, gives it to the refrigerant in the evaporator and returns colder.',
			features: ['source-connections', 'source-supply', 'source-return', 'source-direction'],
			apart: [-0.1, 0, 0],
		},
		moving: ['source-direction'],
	},
	groundwater: {
		element: {
			id: 'heat-source',
			label: 'Groundwater',
			description:
				'Groundwater drawn from one well passes through the evaporator, gives up heat and is returned through a second well.',
			features: ['source-connections', 'source-supply', 'source-return', 'source-direction'],
			apart: [-0.1, 0, 0],
		},
		moving: ['source-direction'],
	},
};

/** The four refrigerant lines, clockwise from the evaporator, each with its direction marks. */
const LINES: ExplainerElement[] = [
	{
		id: 'suction-line',
		label: 'Suction line',
		description: 'Carries the cold, low-pressure vapour from the evaporator to the compressor.',
		features: ['suction-line', 'suction-flow'],
	},
	{
		id: 'discharge-line',
		label: 'Discharge line',
		description: 'Carries the hot, high-pressure gas from the compressor to the condenser.',
		features: ['discharge-line', 'discharge-flow'],
	},
	{
		id: 'liquid-line',
		label: 'Liquid line',
		description:
			'Carries the condensed refrigerant, still at high pressure, from the condenser to the expansion valve.',
		features: ['liquid-line', 'liquid-flow'],
	},
	{
		id: 'expansion-line',
		label: 'Line to the evaporator',
		description: 'Carries the cold mixture of liquid and vapour from the expansion valve back to the evaporator.',
		features: ['expansion-line', 'expansion-flow'],
	},
];
const HEATING = ['heating-connections', 'heating-flow', 'heating-return', 'heating-direction'];

/** The elements of a refrigerant circuit, in the order the refrigerant meets them. */
function circuitElements(source: HeatSource, heatingApart: Vec3): ExplainerElement[] {
	return [
		{
			id: 'evaporator',
			label: 'Evaporator',
			description: airborne(source)
				? 'A finned coil. Outdoor air passes between the fins and gives heat to the refrigerant in the tubes, which evaporates.'
				: 'A heat exchanger in which the refrigerant takes up heat from the source and evaporates. Drawn as a plate heat exchanger.',
			features: airborne(source) ? ['evaporator'] : ['evaporator', 'evaporator-section', 'evaporator-channels'],
			// Indoors the ducts stand to its left, so it moves back instead.
			apart: source === 'ducted-air' ? [0, 0, -0.12] : [-0.1, 0, 0],
		},
		SOURCE_FEATURES[source].element,
		{
			id: 'compressor',
			label: 'Compressor',
			description:
				'Driven by an electric motor. It draws in the refrigerant vapour and compresses it, which raises its pressure and its temperature.',
			features: ['compressor', 'compressor-mount', 'compressor-section', 'compressor-mechanism'],
			apart: [0, 0.12, 0],
		},
		{
			id: 'condenser',
			label: 'Condenser',
			description:
				'A heat exchanger in which the hot refrigerant gives its heat to the heating water and condenses. The two pass each other in separate channels.',
			features: ['condenser', 'condenser-section', 'condenser-channels'],
			apart: heatingApart,
		},
		{
			id: 'heating-circuit',
			label: 'Heating water',
			description:
				'Heating water arrives cooler (return), passes through the condenser and leaves warmer (flow) towards the heating system.',
			features: HEATING,
			apart: heatingApart,
		},
		{
			id: 'expansion-valve',
			label: 'Expansion valve',
			description:
				'A narrowing that lowers the pressure of the liquid refrigerant, and with it its temperature, before it returns to the evaporator.',
			features: ['expansion-valve'],
			apart: [0, -0.02, 0.14],
		},
		...LINES,
	];
}

/** The refrigerant's four states, in the order the cycle passes them, as the steps name them. */
const COLD_MIXTURE: MediumCondition = { pressure: 'low', temperature: 'cold', phase: 'mixture' };
const COOL_VAPOUR: MediumCondition = { pressure: 'low', temperature: 'cool', phase: 'vapour' };
const HOT_GAS: MediumCondition = { pressure: 'high', temperature: 'hot', phase: 'vapour' };
const WARM_LIQUID: MediumCondition = { pressure: 'high', temperature: 'warm', phase: 'liquid' };

/**
 * How the circuit pictures draw the refrigerant's temperature (`REFRIGERANT_STATE`): a convention,
 * stated beside the picture, never a measurement.
 */
const TEMPERATURE_CONVENTION: ExplainerConvention[] = [
	{ tone: 'refrigerant', tint: REFRIGERANT_STATE.hot, label: 'Hot gas, high pressure' },
	{ tone: 'refrigerant', tint: REFRIGERANT_STATE.warm, label: 'Warm liquid, high pressure' },
	{ tone: 'refrigerant', tint: REFRIGERANT_STATE.cold, label: 'Cold mixture, low pressure' },
	{ tone: 'refrigerant', tint: REFRIGERANT_STATE.cool, label: 'Cool vapour, low pressure' },
];

/** The four steps of the vapour-compression cycle in heating mode. */
function heatingCycle(source: HeatSource): OperatingStep[] {
	const sourceElement = SOURCE_FEATURES[source].element.id;
	return [
		{
			id: 'evaporation',
			title: 'Evaporation',
			text: 'The refrigerant reaches the evaporator as a cold mixture of liquid and vapour at low pressure. It is colder than the heat source, so heat flows from the source into it and the liquid evaporates. It leaves as low-pressure vapour.',
			elements: ['evaporator', sourceElement, 'expansion-line', 'suction-line'],
			moving: [
				...SOURCE_FEATURES[source].moving,
				...(airborne(source) ? [] : ['evaporator-channels']),
				'expansion-flow',
				'suction-flow',
			],
			medium: { from: COLD_MIXTURE, to: COOL_VAPOUR },
		},
		{
			id: 'compression',
			title: 'Compression',
			text: 'The compressor draws in the vapour and compresses it. Pressure and temperature rise together, and the refrigerant leaves as hot gas at high pressure.',
			elements: ['compressor', 'suction-line', 'discharge-line'],
			moving: ['compressor', 'compressor-mount', 'compressor-mechanism', 'suction-flow', 'discharge-flow'],
			medium: { from: COOL_VAPOUR, to: HOT_GAS },
		},
		{
			id: 'condensation',
			title: 'Condensation',
			text: 'In the condenser the hot gas is warmer than the heating water, so it gives its heat to the water and condenses at high pressure. The heating water leaves warmer than it arrived; the refrigerant leaves as a liquid.',
			elements: ['condenser', 'heating-circuit', 'discharge-line', 'liquid-line'],
			moving: ['discharge-flow', 'condenser-channels', 'heating-direction', 'liquid-flow'],
			medium: { from: HOT_GAS, to: WARM_LIQUID },
		},
		{
			id: 'expansion',
			title: 'Expansion',
			text: 'The expansion valve lets the liquid through a narrowing. Its pressure drops and its temperature with it: a cold mixture of liquid and vapour flows back to the evaporator, and the cycle begins again.',
			elements: ['expansion-valve', 'liquid-line', 'expansion-line'],
			moving: ['liquid-flow', 'expansion-valve', 'expansion-flow'],
			medium: { from: WARM_LIQUID, to: COLD_MIXTURE },
		},
	];
}

const PRINCIPLE: ExplainerSection = {
	heading: 'Operating principle',
	paragraphs: [
		'A heat pump moves heat from a colder place to a warmer one. It takes low-temperature heat from a source and uses a compressor, driven by electricity, to bring that heat to a temperature that is useful for heating.',
		'It can do so because a liquid evaporates at a low temperature when its pressure is low and condenses at a high temperature when its pressure is high. The refrigerant is sent round a closed circuit that keeps one side at low pressure and the other at high pressure.',
	],
	basis: 'principle',
};

const SIMPLIFIED: ExplainerSection = {
	heading: 'What the picture simplifies',
	paragraphs: [
		'The circuit is laid out as a textbook draws it, in one plane and in the order the refrigerant passes through it. In a product the same elements are packed differently, and controls, sensors, a filter and safety devices that every unit has are left out.',
		'The refrigerant is drawn in one colour, mixed towards orange where it is hot and towards blue where it is cold. That is a drawing convention: real pipes are not coloured, and the shades order the four states without measuring them. The speed of the animation and the playback speed say nothing about how fast anything happens in a machine.',
		'The sections are drawn, not cut: a compressor shows its motor below and its compression stage above, as a generic stack, and a plate heat exchanger shows its channels as straight slots. Real compressors are scroll, rotary or piston machines, and real plates are embossed so that the fluids swirl through them.',
	],
	basis: 'simplification',
};

const OTHER_MODES: ExplainerSection = {
	heading: 'Other operating modes',
	paragraphs: [
		'The sequence shown is heating. Many heat pumps can also cool: an electrically operated reversing valve sends the refrigerant the other way round, and the two heat exchangers swap roles. That mode is not shown here.',
	],
	basis: 'common',
};

const NOT_COVERED: ExplainerSection = {
	heading: 'What this does not say',
	paragraphs: [
		'Efficiency, output, sound, refrigerant type and dimensions differ from product to product and are not stated here. Use a manufacturer’s data for any of them.',
	],
	basis: 'varies',
};

interface CircuitSubject {
	subject: string;
	summary: string;
	glyph: string;
	source: HeatSource;
	enclosure?: string[];
	housing?: ExplainerElement[];
	heatingApart?: Vec3;
	sections: ExplainerSection[];
	references: ExplainerReference[];
	qualification?: string;
}

const HOUSING: ExplainerElement = {
	id: 'housing',
	label: 'Housing',
	description: 'The casing. Everything shown inside it is one sealed refrigerant circuit.',
	features: ['housing', 'base'],
};
/** The air-source housing also carries the control panel, which opens with it. */
const HOUSING_WITH_CONTROL: ExplainerElement = { ...HOUSING, features: ['housing', 'base', 'control', 'display'] };

const labelOf = (subject: string): string =>
	HEAT_PUMP_CLASSES.find((productClass) => productClass.id === subject)?.label ?? subject;
const noteOf = (subject: string): string | undefined =>
	HEAT_PUMP_CLASSES.find((productClass) => productClass.id === subject)?.note;

/** An explainer whose picture is a refrigerant circuit at work. */
function circuitExplainer(stated: CircuitSubject): TechnologyExplainer {
	const housing = stated.housing ?? [airborne(stated.source) ? HOUSING_WITH_CONTROL : HOUSING];
	return {
		subject: stated.subject,
		title: labelOf(stated.subject),
		summary: stated.summary,
		picture: {
			glyph: stated.glyph,
			enclosure: stated.enclosure ?? housing.flatMap((element) => element.features),
			sections: airborne(stated.source) ? ['compressor', 'condenser'] : ['evaporator', 'compressor', 'condenser'],
		},
		elements: [...circuitElements(stated.source, stated.heatingApart ?? [0.08, 0, 0]), ...housing],
		steps: heatingCycle(stated.source),
		sequenceTitle: 'Heating mode',
		sections: stated.sections,
		conventions: TEMPERATURE_CONVENTION,
		...(stated.qualification ? { qualification: stated.qualification } : {}),
		references: stated.references,
	};
}

/** An explainer whose picture is the class's own navigation glyph: text, and no claim about workings. */
function describedExplainer(
	subject: string,
	summary: string,
	sections: ExplainerSection[],
	references: ExplainerReference[] = [],
): TechnologyExplainer {
	const productClass = HEAT_PUMP_CLASSES.find((candidate) => candidate.id === subject);
	if (!productClass) throw new Error(`No product class "${subject}"`);
	return {
		subject,
		title: productClass.label,
		summary,
		picture: { glyph: productClass.glyph },
		elements: [],
		steps: [],
		sections,
		...(productClass.note ? { qualification: productClass.note } : {}),
		references,
	};
}

const reading = (paragraphs: string[]): ExplainerSection => ({
	heading: 'Under the working reading',
	paragraphs,
	basis: 'unresolved',
});
const notEstablished = (paragraphs: string[]): ExplainerSection => ({
	heading: 'What is not established',
	paragraphs,
	basis: 'unresolved',
});

// ── Split: the same circuit in two housings ──────────────────────────────────────────────────

const SPLIT_UNITS: ExplainerElement[] = [
	{
		id: 'outdoor-unit',
		label: 'Outdoor unit',
		description:
			'Stands outside. It holds the evaporator with its fan and the compressor; here also the expansion valve, whose place differs between products.',
		features: ['outdoor-housing', 'outdoor-base'],
	},
	{
		id: 'indoor-unit',
		label: 'Indoor unit',
		description: 'Stands inside. It holds the condenser, so every part that handles heating water is indoors.',
		features: ['indoor-housing', 'indoor-base'],
	},
	{
		id: 'wall',
		label: 'Building wall',
		description: 'Only the two refrigerant lines cross it: hot gas on its way in, liquid on its way back out.',
		features: ['wall'],
	},
];

const SPLIT_SECTIONS: ExplainerSection[] = [
	{
		heading: 'What makes it a split',
		paragraphs: [
			'The refrigerant circuit is divided between two units. The outdoor unit usually holds the evaporator and the compressor; the indoor unit holds the condenser. Refrigerant lines join the two through the wall, so refrigerant, not water, is what crosses it.',
			'All parts that handle water are indoors. No water pipe runs outside, and the opening in the wall only has to take two thin lines.',
		],
		basis: 'principle',
	},
	{
		heading: 'What follows from it',
		paragraphs: [
			'The circuit is completed on site: the lines between the units are connected and filled by an installer who is qualified to handle refrigerant. A monobloc arrives with its circuit complete instead.',
		],
		basis: 'common',
	},
	SIMPLIFIED,
	OTHER_MODES,
	NOT_COVERED,
];

const split = (subject: string, summary: string, lead?: ExplainerSection): TechnologyExplainer =>
	circuitExplainer({
		subject,
		summary,
		glyph: 'split-workings',
		source: 'air',
		enclosure: ['outdoor-housing', 'outdoor-base', 'indoor-housing', 'indoor-base'],
		housing: SPLIT_UNITS,
		heatingApart: [0.06, 0, 0],
		sections: lead ? [lead, ...SPLIT_SECTIONS] : SPLIT_SECTIONS,
		references: [...CYCLE, VAILLANT, DIMPLEX],
		...(noteOf(subject) ? { qualification: noteOf(subject) } : {}),
	});

const MONOBLOC_SECTION: ExplainerSection = {
	heading: 'What makes it a monobloc',
	paragraphs: [
		'A monobloc holds every central part, the whole refrigerant circuit included, in one unit. The circuit is complete when the unit leaves the factory: no refrigerant line is laid on site.',
		'Standing outdoors, the unit is joined to the building by the two heating water pipes on the right of the picture. They cross the wall, which needs a larger opening than refrigerant lines do, and the water in them is outdoors.',
	],
	basis: 'principle',
};

const AIR_SECTION: ExplainerSection = {
	heading: 'Air as the heat source',
	paragraphs: [
		'Outdoor air holds heat even when it is cold: the refrigerant in the evaporator is colder still, so heat flows from the air into it. A fan keeps fresh air moving through the evaporator, and the heat ends up in the heating water.',
	],
	basis: 'principle',
};

const INDOOR_MONOBLOC_SECTION: ExplainerSection = {
	heading: 'What makes it an indoor monobloc',
	paragraphs: [
		'The circuit is the one explained under Air-to-Water, complete in one housing like any monobloc. The difference is where it stands: indoors, so neither refrigerant nor heating water is outside, and air is what crosses the wall.',
		'The fan draws outdoor air in through one duct, through the evaporator, and blows the cooled air out through the other. Where the ducts are placed differs by product; the picture puts both on one side.',
	],
	basis: 'principle',
};

/** One explainer per product class, in the order of the hierarchy. */
export const HEAT_PUMP_EXPLAINERS: readonly TechnologyExplainer[] = [
	circuitExplainer({
		subject: 'heat-pump',
		summary:
			'A heat pump takes heat from a colder source and delivers it at a higher temperature for heating. Every heat pump in this hierarchy does it with the same four elements in one closed refrigerant circuit, shown here with no particular heat source.',
		glyph: 'heat-pump-workings',
		source: 'unspecified',
		sections: [
			PRINCIPLE,
			{
				heading: 'Heat sources',
				paragraphs: [
					'The classes below differ in where the heat comes from: outdoor air, the ground by way of a brine circuit, or groundwater. The circuit itself stays the same; what changes is the evaporator and what is connected to it.',
				],
				basis: 'common',
			},
			SIMPLIFIED,
			OTHER_MODES,
			NOT_COVERED,
		],
		references: CYCLE,
	}),
	circuitExplainer({
		subject: A2W,
		summary:
			'An air-to-water heat pump takes heat from outdoor air and gives it to heating water. A fan draws the air through a finned evaporator; the rest is the same refrigerant circuit every heat pump has.',
		glyph: 'air-source-workings',
		source: 'air',
		sections: [
			AIR_SECTION,
			{
				heading: 'How the classes below differ',
				paragraphs: [
					'They differ in where the refrigerant circuit is. A monobloc keeps all of it in one unit, outdoors or indoors. A split divides it between an outdoor and an indoor unit. The picture here shows the circuit in one housing.',
				],
				basis: 'common',
			},
			SIMPLIFIED,
			OTHER_MODES,
			NOT_COVERED,
		],
		references: [...CYCLE, VAILLANT],
	}),
	circuitExplainer({
		subject: `${A2W}/outdoor-monobloc`,
		summary:
			'An outdoor monobloc is an air-to-water heat pump whose whole refrigerant circuit stands outdoors in one unit. Only heating water runs between it and the building.',
		glyph: 'air-source-workings',
		source: 'air',
		sections: [MONOBLOC_SECTION, AIR_SECTION, SIMPLIFIED, OTHER_MODES, NOT_COVERED],
		references: [...CYCLE, VAILLANT, DIMPLEX],
	}),
	describedExplainer(
		`${A2W}/outdoor-monobloc/outdoor-unit-and-indoor-unit`,
		'A monobloc outdoor unit together with a unit indoors. The outdoor unit holds the whole refrigerant circuit; what the indoor unit holds is not stated by the reference this hierarchy comes from.',
		[
			reading([
				'The indoor unit is read as a hydraulic unit: it handles heating water and holds no refrigerant. Heating water pipes join the two units through the wall. How the refrigerant circuit in the outdoor unit works is explained under Outdoor Monobloc.',
			]),
			notEstablished([
				'Which parts the indoor unit contains, and whether one is always supplied with the outdoor unit.',
			]),
		],
		[VAILLANT],
	),
	circuitExplainer({
		subject: `${A2W}/outdoor-monobloc/outdoor-unit`,
		summary:
			'The outdoor unit of a monobloc holds the whole refrigerant circuit: evaporator, compressor, condenser and expansion valve. Heating water, not refrigerant, leaves it.',
		glyph: 'air-source-workings',
		source: 'air',
		sections: [MONOBLOC_SECTION, AIR_SECTION, SIMPLIFIED, OTHER_MODES, NOT_COVERED],
		references: [...CYCLE, VAILLANT, DIMPLEX],
	}),
	describedExplainer(
		`${A2W}/outdoor-monobloc/indoor-unit`,
		'The indoor counterpart of an outdoor monobloc. Because the monobloc keeps its refrigerant circuit outdoors, this unit is read as one that handles heating water only.',
		[
			reading([
				'It receives the heating water the outdoor unit has warmed and passes it on to the heating system. It has no refrigerant circuit and therefore no operating sequence of its own to show.',
			]),
			notEstablished([
				'Which hydraulic parts it contains. That differs by product and was not given with the hierarchy.',
			]),
		],
	),
	describedExplainer(
		`${A2W}/outdoor-monobloc/appliance-interface`,
		'A control or communication component that belongs to an outdoor monobloc. One manufacturer uses the name for a wall-mounted control component; nothing more specific is claimed here.',
		[
			notEstablished([
				'What the interface connects, what it controls and whether other manufacturers use the term. It is not part of the refrigerant circuit, so there is no operating sequence to show.',
			]),
		],
	),
	split(
		`${A2W}/split`,
		'A split heat pump divides the refrigerant circuit between an outdoor unit and an indoor unit. Refrigerant lines, not water pipes, cross the wall between them.',
	),
	split(
		`${A2W}/split/indoor-unit-and-outdoor-unit`,
		'Both units of a split heat pump taken together. The picture and the sequence are those of the split system itself.',
	),
	split(
		`${A2W}/split/indoor-unit`,
		'The indoor unit of a split heat pump holds the condenser: here the refrigerant gives its heat to the heating water. It is shown on the right, with the outdoor unit it cannot work without.',
		{
			heading: 'What this unit does',
			paragraphs: [
				'Hot gas arrives from the outdoor unit through one refrigerant line, condenses in the condenser and returns as a liquid through the other. All parts that handle heating water are in this unit.',
			],
			basis: 'principle',
		},
	),
	split(
		`${A2W}/split/outdoor-unit`,
		'The outdoor unit of a split heat pump takes the heat from the outdoor air: it usually holds the evaporator with its fan and the compressor. It is shown on the left, with the indoor unit it cannot work without.',
		{
			heading: 'What this unit does',
			paragraphs: [
				'The refrigerant evaporates here, taking up heat from the air, and is compressed. It leaves as hot gas through one refrigerant line and comes back as a liquid through the other. No water runs to this unit.',
			],
			basis: 'principle',
		},
	),
	circuitExplainer({
		subject: `${A2W}/indoor-monobloc`,
		summary:
			'An indoor monobloc is an air-to-water heat pump whose whole refrigerant circuit stands indoors in one unit. Outdoor air is brought to it and carried away again through two air ducts in the wall.',
		glyph: 'indoor-monobloc-workings',
		source: 'ducted-air',
		sections: [INDOOR_MONOBLOC_SECTION, AIR_SECTION, SIMPLIFIED, OTHER_MODES, NOT_COVERED],
		references: [WOLF_MONOBLOC, ...CYCLE],
	}),
	describedExplainer(
		`${A2W}/indoor-monobloc/indoor-unit-and-outdoor-unit`,
		'The reference hierarchy lists an indoor unit and an outdoor unit under the indoor monobloc. A monobloc keeps its refrigerant circuit in one housing, so what the outdoor unit would be is unclear.',
		[
			notEstablished([
				'Whether an outdoor unit exists for this class at all, and what it would contain. No explanation of workings is given until that is known.',
			]),
		],
	),
	circuitExplainer({
		subject: `${A2W}/indoor-monobloc/indoor-unit`,
		summary:
			'Read as the indoor monobloc itself: the one unit that holds the whole refrigerant circuit and stands indoors, with its air ducts.',
		glyph: 'indoor-monobloc-workings',
		source: 'ducted-air',
		sections: [
			reading([
				'Everything said under Indoor Monobloc applies, and the picture is the same. The reference does not say how this class differs from it.',
			]),
			INDOOR_MONOBLOC_SECTION,
			SIMPLIFIED,
			NOT_COVERED,
		],
		references: [WOLF_MONOBLOC, ...CYCLE],
		...(noteOf(`${A2W}/indoor-monobloc/indoor-unit`)
			? { qualification: noteOf(`${A2W}/indoor-monobloc/indoor-unit`) }
			: {}),
	}),
	describedExplainer(
		`${A2W}/indoor-monobloc/outdoor-unit`,
		'It is unclear what stands outdoors when the monobloc is indoors. It might be an air terminal or a separate evaporator; the reference does not say.',
		[
			notEstablished([
				'What this unit is. Nothing about its function is stated here, because either reading would be a guess.',
			]),
		],
	),
	describedExplainer(
		`${A2W}/indoor-installation`,
		'A heat pump installed indoors. The class says where the equipment stands and nothing about where its refrigerant circuit is or how air reaches it.',
		[
			reading([
				'Any air-to-water arrangement with equipment indoors could be meant. How a heat pump works in general is explained under Heat Pump; this class adds no workings of its own.',
			]),
			notEstablished([
				'Which arrangement is meant: an indoor monobloc, the indoor part of a split, or something else.',
			]),
		],
	),
	circuitExplainer({
		subject: 'heat-pump/brine-to-water',
		summary:
			'A brine-to-water heat pump takes heat from the ground. Brine runs through a closed loop in the ground, brings the heat to the evaporator and returns colder; the rest is the same refrigerant circuit.',
		glyph: 'brine-source-workings',
		source: 'brine',
		sections: [
			{
				heading: 'The ground as the heat source',
				paragraphs: [
					'The ground is reached through a closed loop of pipe, laid flat as a collector or run down a borehole as a probe. The brine in it never leaves the loop: it only carries heat from the ground to the evaporator.',
					'Brine and refrigerant pass each other in the evaporator without mixing, which is why the evaporator is drawn as a plate heat exchanger and has no fan.',
				],
				basis: 'common',
			},
			{
				heading: 'What the picture leaves out',
				paragraphs: [
					'The loop in the ground and the pump that moves the brine. The two pipes on the left are where the loop is connected.',
				],
				basis: 'simplification',
			},
			SIMPLIFIED,
			OTHER_MODES,
			NOT_COVERED,
		],
		references: [...CYCLE, WOLF_TYPES],
	}),
	circuitExplainer({
		subject: 'heat-pump/water-to-water',
		summary:
			'A water-to-water heat pump takes heat from groundwater. The water is drawn from one well, gives up heat in the evaporator and is returned through a second well.',
		glyph: 'groundwater-source-workings',
		source: 'groundwater',
		sections: [
			{
				heading: 'Groundwater as the heat source',
				paragraphs: [
					'Unlike a brine loop this is an open system: the groundwater itself passes through the heat pump and goes back into the ground colder. It needs two wells, one to draw from and one to return to.',
				],
				basis: 'common',
			},
			{
				heading: 'What the picture leaves out',
				paragraphs: [
					'The two wells and the pump that draws the water. The two pipes on the left are where they are connected.',
				],
				basis: 'simplification',
			},
			SIMPLIFIED,
			OTHER_MODES,
			NOT_COVERED,
		],
		references: [...CYCLE, WOLF_TYPES],
	}),
	circuitExplainer({
		subject: 'heat-pump/flexible-heat-source',
		summary:
			'Read as a heat pump that can be connected to more than one kind of heat source. The source side is left open; which sources are supported is a matter of the product.',
		glyph: 'heat-pump-workings',
		source: 'unspecified',
		sections: [
			reading([
				'The refrigerant circuit is the one every heat pump has, shown here as under Heat Pump with no source implied. What is flexible is what the evaporator is connected to.',
			]),
			notEstablished([
				'Which source configurations are meant, and whether changing between them needs additional parts.',
			]),
			SIMPLIFIED,
		],
		references: [IEA, BCCAMPUS],
		...(noteOf('heat-pump/flexible-heat-source') ? { qualification: noteOf('heat-pump/flexible-heat-source') } : {}),
	}),
];
