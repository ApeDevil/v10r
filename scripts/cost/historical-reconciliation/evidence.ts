export interface EvidenceDay {
	label: string;
	state: 'settled' | 'partial';
	revisions: number;
	calibrated: string[];
	functionRuns: number;
	activeCpuHours: number | null;
	memoryGbHours: number | null;
	originGb: number | null;
	functionStorageGb: number | null;
	retainedDeployments: number | null;
	functionBundleGb: number | null;
	releases: number | null;
	buildMinutes: number | null;
	meteredUsd: number | null;
	edgeRequests: number | null;
	databaseAwakeHours: number | null;
}

export interface HistoricalEvidence {
	origin: 'synthetic' | 'historical';
	days: EvidenceDay[];
	databasePeriod: { days: number; computeUnitHours: number } | null;
	redisPeriod: { days: number; commands: number } | null;
	cdnPeriod: { days: number; requests: number } | null;
}

type Fields = Record<string, unknown>;

const isAmount = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const isAmountOrNull = (value: unknown) => value === null || isAmount(value);

const DAY_FIELDS: Record<keyof EvidenceDay, (value: unknown) => boolean> = {
	label: (value) => typeof value === 'string' && /^day-\d+$/.test(value),
	state: (value) => value === 'settled' || value === 'partial',
	revisions: (value) => Number.isInteger(value) && (value as number) >= 1,
	calibrated: (value) =>
		Array.isArray(value) && value.every((name) => ['unitRates', 'storageRates', 'runFactor'].includes(name)),
	functionRuns: (value) => isAmount(value) && (value as number) > 0,
	activeCpuHours: isAmountOrNull,
	memoryGbHours: isAmountOrNull,
	originGb: isAmountOrNull,
	functionStorageGb: isAmountOrNull,
	retainedDeployments: isAmountOrNull,
	functionBundleGb: isAmountOrNull,
	releases: isAmountOrNull,
	buildMinutes: isAmountOrNull,
	meteredUsd: isAmountOrNull,
	edgeRequests: isAmountOrNull,
	databaseAwakeHours: isAmountOrNull,
};

const isPeriod = (amount: string) => (value: unknown) =>
	value === null ||
	fieldProblems('period', value, {
		days: (days) => isAmount(days) && (days as number) > 0,
		[amount]: isAmount,
	}).length === 0;

const EVIDENCE_FIELDS: Record<keyof HistoricalEvidence, (value: unknown) => boolean> = {
	origin: (value) => value === 'synthetic' || value === 'historical',
	days: (value) => Array.isArray(value) && value.length > 0,
	databasePeriod: isPeriod('computeUnitHours'),
	redisPeriod: isPeriod('commands'),
	cdnPeriod: isPeriod('requests'),
};

function fieldProblems(at: string, value: unknown, fields: Record<string, (value: unknown) => boolean>): string[] {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return [`${at}: not an object`];
	const given = value as Fields;
	return [
		...Object.keys(given)
			.filter((name) => !Object.hasOwn(fields, name))
			.map(() => `${at}: a field that the template does not have`),
		...Object.entries(fields)
			.filter(([name, accepts]) => !accepts(given[name]))
			.map(([name]) => `${at}.${name}: missing or not in the template's form`),
	];
}

export function parseEvidence(text: string): HistoricalEvidence {
	const evidence = JSON.parse(text) as HistoricalEvidence;
	const problems = fieldProblems('evidence', evidence, EVIDENCE_FIELDS);
	if (Array.isArray(evidence?.days))
		for (const [index, day] of evidence.days.entries())
			problems.push(...fieldProblems(`days[${index}]`, day, DAY_FIELDS));
	if (problems.length > 0) throw new Error(`historical evidence refused:\n  ${problems.join('\n  ')}`);
	return evidence;
}
