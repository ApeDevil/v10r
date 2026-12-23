import type { Locale } from '#lib/i18n/index.ts';
import type { Estimate, SupplyConditions, SupplyGroup } from './supply-adoption.ts';

type Reading = 'estimate' | 'share' | 'count' | 'amount' | 'delay' | 'budget';

const GROUP_NUMBERS = {
	units: 'count',
	usageProbability: 'share',
	codeKb: 'estimate',
	sharedKb: 'estimate',
	firstUseRoundTrips: 'estimate',
	repeatUses: 'estimate',
	activationOverheadMs: 'estimate',
	initializationMs: 'estimate',
	hiddenWorkMsPerMinute: 'estimate',
	memoryMb: 'estimate',
	dataKb: 'estimate',
	dataRoundTrips: 'estimate',
} as const satisfies Partial<Record<keyof SupplyGroup, Reading>>;

const CONDITION_NUMBERS = {
	roundTripMs: 'delay',
	downloadKbps: 'amount',
	cpuSlowdown: 'amount',
	returnVisitShare: 'share',
	firstUseBudgetMs: 'budget',
	memoryBudgetMb: 'budget',
} as const satisfies Record<keyof SupplyConditions, Reading>;

export const YES_NO_UNKNOWN = ['yes', 'no', 'unknown'] as const;

export const GROUP_CHOICES = {
	sharedAtStartup: YES_NO_UNKNOWN,
	mustWorkWhileHidden: YES_NO_UNKNOWN,
	editsSurvive: YES_NO_UNKNOWN,
	visibleBeforeCode: YES_NO_UNKNOWN,
	failureCanRetry: YES_NO_UNKNOWN,
	closeStopsWork: YES_NO_UNKNOWN,
	offline: ['not-needed', 'needed', 'cached-ahead', 'unknown'],
	codeToday: ['startup', 'on-demand'],
	dataToday: ['startup', 'on-demand'],
	initializationToday: ['startup', 'first-use'],
	suspensionToday: ['keeps-working', 'stops'],
	memoryToday: ['kept', 'disposed'],
} as const;

export type GroupNumber = keyof typeof GROUP_NUMBERS;
export type ConditionNumber = keyof typeof CONDITION_NUMBERS;
export type GroupChoice = keyof typeof GROUP_CHOICES;
export type GroupDraft = Record<GroupNumber | GroupChoice | 'name' | 'regressions', string>;
export type ConditionsDraft = Record<ConditionNumber, string>;
export type InputProblem =
	| 'not-a-number'
	| 'missing'
	| 'one-number'
	| 'whole-number'
	| 'above-zero'
	| 'over-100'
	| 'order';

export interface DraftReading<T, K extends string> {
	value: T | null;
	problems: Partial<Record<K, InputProblem>>;
	missing: readonly K[];
}

const keysOf = <K extends string>(record: Record<K, unknown>) => Object.keys(record) as K[];
const settle = (value: number) => Number(value.toPrecision(12));

const decimalMark = (locale: Locale) => (locale === 'en' ? '.' : ',');

function draftNumber(estimate: Estimate, reading: Reading, locale: Locale): string {
	if (estimate === null) return '';
	const ends = typeof estimate === 'number' ? [estimate] : estimate;
	return ends
		.map((end) => String(reading === 'share' ? settle(end * 100) : end).replace('.', decimalMark(locale)))
		.join('-');
}

const NUMBER_OR_RANGE = /^(\d*[.,]?\d+)(?:\s*[-–]\s*(\d*[.,]?\d+))?$/;

function readNumber(text: string, reading: Reading, locale: Locale): Estimate | InputProblem {
	const trimmed = text.trim();
	if (trimmed === '') return reading === 'count' || reading === 'amount' || reading === 'delay' ? 'missing' : null;
	const match = NUMBER_OR_RANGE.exec(trimmed);
	const parse = (digits = '') =>
		digits.includes(locale === 'en' ? ',' : '.') ? Number.NaN : Number(digits.replace(',', '.'));
	const low = parse(match?.[1]);
	const high = parse(match?.[2] ?? match?.[1]);
	if (!match || !Number.isFinite(low) || !Number.isFinite(high)) return 'not-a-number';
	const single = match[2] === undefined;
	if (!single && reading !== 'estimate' && reading !== 'share') return 'one-number';
	if (reading === 'count' && !Number.isInteger(low)) return 'whole-number';
	if ((reading === 'count' || reading === 'amount') && low === 0) return 'above-zero';
	if (low > high) return 'order';
	if (reading === 'share') {
		if (high > 100) return 'over-100';
		return single ? low / 100 : [low / 100, high / 100];
	}
	return single ? low : [low, high];
}

function readNumbers<K extends string>(draft: Record<K, string>, readings: Record<K, Reading>, locale: Locale) {
	const values: Partial<Record<K, Estimate>> = {};
	const problems: Partial<Record<K, InputProblem>> = {};
	for (const key of keysOf(readings)) {
		const read = readNumber(draft[key], readings[key], locale);
		if (typeof read === 'string') problems[key] = read;
		else values[key] = read;
	}
	return { values, problems, missing: keysOf(readings).filter((key) => values[key] === null) };
}

const draftAnswer = (answer: boolean | null) => (answer === null ? 'unknown' : answer ? 'yes' : 'no');
const readAnswer = (text: string) => (text === 'unknown' ? null : text === 'yes');

export function draftGroup(group: SupplyGroup, locale: Locale): GroupDraft {
	const numbers = Object.fromEntries(
		keysOf(GROUP_NUMBERS).map((key) => [key, draftNumber(group[key], GROUP_NUMBERS[key], locale)]),
	) as Record<GroupNumber, string>;
	return {
		...numbers,
		name: group.name,
		regressions: group.regressions.join(', '),
		sharedAtStartup: draftAnswer(group.sharedAtStartup),
		mustWorkWhileHidden: draftAnswer(group.mustWorkWhileHidden),
		editsSurvive: draftAnswer(group.editsSurvive),
		visibleBeforeCode: draftAnswer(group.visibleBeforeCode),
		failureCanRetry: draftAnswer(group.failureCanRetry),
		closeStopsWork: draftAnswer(group.closeStopsWork),
		offline: group.offline ?? 'unknown',
		codeToday: group.today.code,
		dataToday: group.today.data,
		initializationToday: group.today.initialization,
		suspensionToday: group.today.suspension,
		memoryToday: group.today.memory,
	};
}

export function draftConditions(conditions: SupplyConditions, locale: Locale): ConditionsDraft {
	return Object.fromEntries(
		keysOf(CONDITION_NUMBERS).map((key) => [key, draftNumber(conditions[key], CONDITION_NUMBERS[key], locale)]),
	) as ConditionsDraft;
}

export function readGroup(draft: GroupDraft, locale: Locale): DraftReading<SupplyGroup, GroupNumber | GroupChoice> {
	const { values, problems, missing } = readNumbers<GroupNumber>(draft, GROUP_NUMBERS, locale);
	const unanswered = keysOf(GROUP_CHOICES).filter((key) => draft[key] === 'unknown');
	if (Object.keys(problems).length > 0) return { value: null, problems, missing: [...missing, ...unanswered] };
	return {
		value: {
			...(values as Pick<SupplyGroup, GroupNumber>),
			name: draft.name,
			sharedAtStartup: readAnswer(draft.sharedAtStartup),
			mustWorkWhileHidden: readAnswer(draft.mustWorkWhileHidden),
			editsSurvive: readAnswer(draft.editsSurvive),
			visibleBeforeCode: readAnswer(draft.visibleBeforeCode),
			failureCanRetry: readAnswer(draft.failureCanRetry),
			closeStopsWork: readAnswer(draft.closeStopsWork),
			offline: draft.offline === 'unknown' ? null : (draft.offline as SupplyGroup['offline']),
			regressions: draft.regressions
				.split(',')
				.map((name) => name.trim())
				.filter(Boolean),
			today: {
				code: draft.codeToday,
				data: draft.dataToday,
				initialization: draft.initializationToday,
				suspension: draft.suspensionToday,
				memory: draft.memoryToday,
			} as SupplyGroup['today'],
		},
		problems,
		missing: [...missing, ...unanswered],
	};
}

export function readConditions(
	draft: ConditionsDraft,
	locale: Locale,
): DraftReading<SupplyConditions, ConditionNumber> {
	const { values, problems, missing } = readNumbers<ConditionNumber>(draft, CONDITION_NUMBERS, locale);
	return { value: Object.keys(problems).length > 0 ? null : (values as SupplyConditions), problems, missing };
}
