import type { SupplyConditions, SupplyGroup } from './supply-adoption.ts';
import type { SupplyAdoptionWords } from './supply-adoption-words.ts';

export const SLOW_PHONE: SupplyConditions = {
	roundTripMs: 150,
	downloadKbps: 1600,
	cpuSlowdown: 4,
	returnVisitShare: 0,
	firstUseBudgetMs: 300,
	memoryBudgetMb: 50,
};

export const MEASURED_TOOLS: SupplyGroup = {
	name: 'tools',
	units: 10,
	usageProbability: 0.2,
	codeKb: 10,
	sharedKb: 0,
	sharedAtStartup: false,
	firstUseRoundTrips: 1,
	repeatUses: 1,
	activationOverheadMs: 0,
	initializationMs: 1,
	hiddenWorkMsPerMinute: 0,
	mustWorkWhileHidden: false,
	memoryMb: 1,
	dataKb: 0,
	dataRoundTrips: 1,
	editsSurvive: true,
	visibleBeforeCode: true,
	failureCanRetry: true,
	closeStopsWork: true,
	offline: 'not-needed',
	regressions: [],
	today: {
		code: 'startup',
		data: 'startup',
		initialization: 'first-use',
		suspension: 'stops',
		memory: 'kept',
	},
};

export const HEAVY_RARE: SupplyGroup = {
	...MEASURED_TOOLS,
	name: 'heavy-rare',
	units: 2,
	usageProbability: 0.05,
	codeKb: 100,
};

export const SMALL_FREQUENT: SupplyGroup = {
	...MEASURED_TOOLS,
	name: 'small-frequent',
	usageProbability: 0.8,
	codeKb: 2,
};

const DESK_UNITS: SupplyGroup = {
	...MEASURED_TOOLS,
	name: 'Desk playground units',
	units: 3,
	usageProbability: 1,
	codeKb: [4.3, 6.7],
	firstUseRoundTrips: [1, 2],
	repeatUses: 1,
	activationOverheadMs: [8, 23],
	initializationMs: null,
	memoryMb: null,
	regressions: ['M4', 'M5'],
};

export const PATIENT: SupplyConditions = { ...SLOW_PHONE, firstUseBudgetMs: 1000 };

export type SupplyExampleId = keyof SupplyAdoptionWords['examples'];

export interface SupplyAdoptionExample {
	id: SupplyExampleId;
	groups: readonly SupplyGroup[];
	conditions: SupplyConditions;
}

export const SUPPLY_ADOPTION_EXAMPLES: readonly SupplyAdoptionExample[] = [
	{
		id: 'small-frequent',
		groups: [SMALL_FREQUENT],
		conditions: SLOW_PHONE,
	},
	{
		id: 'heavy-rare',
		groups: [HEAVY_RARE],
		conditions: PATIENT,
	},
	{
		id: 'mixed-portfolio',
		groups: [SMALL_FREQUENT, HEAVY_RARE],
		conditions: PATIENT,
	},
	{
		id: 'near-tie',
		groups: [{ ...MEASURED_TOOLS, codeKb: 7 }],
		conditions: SLOW_PHONE,
	},
	{
		id: 'initialized-but-idle',
		groups: [
			{
				...SMALL_FREQUENT,
				repeatUses: 10,
				initializationMs: 10,
				hiddenWorkMsPerMinute: 200,
				memoryMb: null,
				today: { ...MEASURED_TOOLS.today, suspension: 'keeps-working' },
			},
		],
		conditions: SLOW_PHONE,
	},
	{
		id: 'edits-would-be-lost',
		groups: [{ ...HEAVY_RARE, editsSurvive: false, memoryMb: 40 }],
		conditions: PATIENT,
	},
	{
		id: 'nothing-known',
		groups: [
			{
				...MEASURED_TOOLS,
				usageProbability: null,
				codeKb: null,
				sharedKb: null,
				sharedAtStartup: null,
				firstUseRoundTrips: null,
				repeatUses: null,
				activationOverheadMs: null,
				initializationMs: null,
				hiddenWorkMsPerMinute: null,
				mustWorkWhileHidden: null,
				memoryMb: null,
				dataKb: null,
				dataRoundTrips: null,
				editsSurvive: null,
				visibleBeforeCode: null,
				failureCanRetry: null,
				closeStopsWork: null,
				offline: null,
				today: { ...MEASURED_TOOLS.today, initialization: 'startup', suspension: 'keeps-working' },
			},
		],
		conditions: { ...SLOW_PHONE, returnVisitShare: null, firstUseBudgetMs: null, memoryBudgetMb: null },
	},
	{
		id: 'desk-playground',
		groups: [DESK_UNITS],
		conditions: { ...SLOW_PHONE, memoryBudgetMb: null },
	},
];

export function exampleNamed(id: string): SupplyAdoptionExample {
	const found = SUPPLY_ADOPTION_EXAMPLES.find((example) => example.id === id);
	if (!found) throw new RangeError(`no supply example ${id}`);
	return found;
}
