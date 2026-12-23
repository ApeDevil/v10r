import type {
	AdoptionAdvice,
	AdoptionDecision,
	AdoptionRuleId,
	PortfolioAdvice,
	StrategyEstimate,
	SupplyStrategy,
} from './supply-adoption.ts';
import type { ConditionNumber, GroupChoice, GroupNumber, InputProblem } from './supply-adoption-form.ts';

export const LAYERS: { name: string; question: string; decisions: { decision: AdoptionDecision; part?: string }[] }[] =
	[
		{
			name: 'Discovery',
			question: 'Is the tool visible before its code arrives?',
			decisions: [{ decision: 'discovery' }],
		},
		{
			name: 'Supply',
			question: 'When are code and data fetched?',
			decisions: [
				{ decision: 'code', part: 'Code' },
				{ decision: 'data', part: 'Data' },
			],
		},
		{ name: 'Initialization', question: 'When is the tool built?', decisions: [{ decision: 'initialization' }] },
		{ name: 'Suspension', question: 'Does a hidden tool keep working?', decisions: [{ decision: 'suspension' }] },
		{
			name: 'Retention',
			question: 'What stays when the tool is hidden or closed?',
			decisions: [
				{ decision: 'memory', part: 'Open instance' },
				{ decision: 'storage', part: 'Stored copies' },
			],
		},
	];

export const OUTCOME_WORDS: Record<PortfolioAdvice['overall'][AdoptionDecision], string> = {
	'leave-unchanged': 'Keep',
	adopt: 'Change',
	'measure-first': 'Measure first',
	'partial-adoption': 'Change for some tools',
};

export const CHOICE_WORDS: Record<AdoptionAdvice['choice'], string> = {
	'declared-ahead': 'listed before its code',
	'after-loading': 'listed after loading',
	startup: 'at startup',
	'on-demand': 'on demand',
	'first-use': 'at first use',
	'keeps-working': 'keeps working',
	stops: 'stops when hidden',
	kept: 'kept',
	disposed: 'discarded',
	'as-is': 'as today',
	'save-edits': 'save the edits',
	'cache-ahead': 'cache the code ahead',
};

export const RULE_WORDS: Record<AdoptionRuleId, string> = {
	'discovery-visible': 'People already see the tool before its code is there.',
	'discovery-hidden': 'The tool only shows up once its code has loaded. List every tool ahead.',
	'discovery-unknown': 'Check whether the tool is listed before its code loads.',
	'code-startup-cheaper': 'First uses would wait longer than the smaller startup saves.',
	'code-on-demand-cheaper': 'The code most visits never use costs more at startup than first uses would wait.',
	'code-near-tie': 'Both ways cost about the same, so a change would not repay its work.',
	'code-saving-too-small': 'Too little code would leave the startup download to matter.',
	'code-over-budget': 'On demand would save time overall, but the first use would exceed your limit.',
	'code-gate-unmet': 'On demand would save time, but a requirement for it is not met.',
	'code-own-run-regressed': 'Your own measurement got worse, and that outranks any estimate.',
	'code-undecided': 'The inputs allow more than one answer.',
	'code-outside-evidence': 'Your inputs lie outside what was measured, so a change is not advised yet.',
	'data-none': 'There is no data to move.',
	'data-startup-cheaper': 'Most visits need the data, so fetching it later would only add waits.',
	'data-startup-not-cheaper': 'Sending the data at startup would not be cheaper.',
	'data-saving-too-small': 'Too little data would leave the startup download to matter.',
	'data-never-measured': 'Data requests and server work were never measured here, so an estimate is not enough.',
	'initialization-already-first-use': 'The tool is already built only when someone opens it.',
	'initialization-startup-harmless': 'Building unused tools at startup costs less than one long task.',
	'initialization-wasted-at-startup': 'Startup spends noticeable time building tools that many visits never open.',
	'initialization-over-budget': 'Building the tool may take longer than a first use is allowed to.',
	'initialization-undecided': 'The cost of building unused tools is not clear enough.',
	'suspension-already-stops': 'Hidden tools already do no work.',
	'suspension-must-work': 'The hidden work is needed, so it goes on.',
	'suspension-nothing-to-stop': 'A hidden tool does no measurable work.',
	'suspension-stops-idle-work': 'Hidden tools work for nothing. Stop that work; the open tool and its state can stay.',
	'suspension-undecided': 'Find out how much a hidden tool works and whether anything needs it.',
	'memory-within-budget': 'The open tools fit your memory limit.',
	'memory-edits-at-risk': 'Discarding the tool would lose edits. Save them elsewhere first.',
	'memory-rebuild-costs-more': 'Rebuilding on every return costs more than keeping the tool open.',
	'memory-over-budget': 'The open tools exceed your memory limit and are cheap to rebuild.',
	'memory-already-disposed': 'Hidden tools are already discarded, and rebuilding them is cheap or memory requires it.',
	'memory-undecided': 'Memory use or rebuild cost is not clear enough.',
	'storage-as-is': 'Edits are safe and nothing more has to be stored.',
	'storage-save-edits': 'Edits live only in the open tool. Save them outside it.',
	'storage-cache-ahead': 'A tool that was never opened cannot load offline. Cache its code ahead.',
	'storage-undecided': 'Check whether edits survive and whether offline use is needed.',
};

type InputName = GroupNumber | GroupChoice | ConditionNumber;

export const INPUT_WORDS: Record<InputName, string> = {
	units: 'Number of similar tools',
	usageProbability: 'Visits that use a given tool (%)',
	codeKb: 'Code per tool (KB, compressed)',
	sharedKb: 'Code these tools share (KB, compressed)',
	firstUseRoundTrips: 'Requests in a row at first use',
	repeatUses: 'Reopenings per visit',
	activationOverheadMs: 'Extra delay per opening (ms)',
	initializationMs: 'Time to build one tool (ms)',
	hiddenWorkMsPerMinute: 'Work while hidden (ms per minute)',
	memoryMb: 'Memory per open tool (MB)',
	dataKb: 'Data per tool (KB, compressed)',
	dataRoundTrips: 'Requests in a row for data',
	roundTripMs: 'Round trip (ms)',
	downloadKbps: 'Download (kbit/s)',
	cpuSlowdown: 'Processor slowdown (1 = desktop)',
	returnVisitShare: 'Visits with the code already cached (%)',
	firstUseBudgetMs: 'Longest acceptable first-use wait (ms)',
	memoryBudgetMb: 'Memory limit for these tools (MB)',
	sharedAtStartup: 'Is the shared code loaded at startup anyway?',
	mustWorkWhileHidden: 'Must a hidden tool keep working?',
	editsSurvive: 'Do edits survive closing the tool?',
	visibleBeforeCode: 'Is the tool listed before its code loads?',
	failureCanRetry: 'Can a failed load be retried?',
	closeStopsWork: 'Does closing stop all work?',
	offline: 'Must it open offline?',
	codeToday: 'Code',
	dataToday: 'Data',
	initializationToday: 'Built',
	suspensionToday: 'Hidden tool',
	memoryToday: 'Open instance',
};

const MEASURE_WORDS: Record<string, string> = {
	...INPUT_WORDS,
	dataLatency: 'How long a data request takes',
	serverWorkPerRequest: 'Server work per data request',
	totalUnits: 'Number of tools in total',
	offline: 'Offline use',
};

export const measureWords = (name: string) => MEASURE_WORDS[name] ?? name;

export const ANSWER_WORDS: Record<string, string> = {
	...CHOICE_WORDS,
	yes: 'Yes',
	no: 'No',
	unknown: 'Not known',
	'not-needed': 'No',
	needed: 'Yes',
	'cached-ahead': 'Yes, cached ahead',
};

export const PROBLEM_WORDS: Record<InputProblem, string> = {
	'not-a-number': 'Write a number like 4.3 or a range like 4-7, or leave it empty.',
	missing: 'This number is needed.',
	'one-number': 'Write one number, not a range.',
	'whole-number': 'Write a whole number.',
	'above-zero': 'This must be more than 0.',
	'over-100': 'This cannot be more than 100 %.',
	order: 'Write the smaller number first.',
};

export const STRATEGY_WORDS: Record<SupplyStrategy, { name: string; does: string }> = {
	eager: { name: 'Eager', does: 'everything at startup' },
	lazy: { name: 'Lazy', does: 'code at first use, then kept' },
	adaptive: { name: 'Adaptive', does: 'like lazy, and hidden tools stop' },
	hybrid: { name: 'Hybrid', does: 'common tools at startup, the rest on demand' },
};

export const ESTIMATE_COLUMNS: { key: keyof StrategyEstimate; name: string; unit: string }[] = [
	{ key: 'startupKb', name: 'Startup code', unit: 'KB' },
	{ key: 'sessionKb', name: 'Code per visit', unit: 'KB' },
	{ key: 'startupWaitMs', name: 'Startup wait', unit: 'ms' },
	{ key: 'firstUseWaitMs', name: 'Opening waits', unit: 'ms' },
	{ key: 'rebuildMs', name: 'Rebuilding', unit: 'ms' },
	{ key: 'sessionWaitMs', name: 'All waits', unit: 'ms' },
	{ key: 'hiddenWorkMsPerMinute', name: 'Hidden work', unit: 'ms/min' },
];

function round(value: number): string {
	return value.toLocaleString('en', { maximumFractionDigits: value < 10 ? 2 : 0 });
}

export function spanWords([low, high]: readonly [number, number], unit = ''): string {
	const suffix = unit && ` ${unit}`;
	if (high === Number.POSITIVE_INFINITY) return low > 0 && low < high ? `${round(low)}${suffix} or more` : 'unknown';
	return round(low) === round(high) ? `${round(low)}${suffix}` : `${round(low)} to ${round(high)}${suffix}`;
}

const DECISION_WORDS: Record<AdoptionDecision, string> = {
	discovery: 'discovery',
	code: 'code supply',
	data: 'data supply',
	initialization: 'initialization',
	suspension: 'suspension',
	memory: 'open instance',
	storage: 'stored copies',
};

export function overallWords(overall: PortfolioAdvice['overall']): string {
	return (['adopt', 'partial-adoption', 'measure-first', 'leave-unchanged'] as const)
		.map((outcome) => {
			const decisions = (Object.keys(overall) as AdoptionDecision[]).filter((name) => overall[name] === outcome);
			return (
				decisions.length && `${OUTCOME_WORDS[outcome]}: ${decisions.map((name) => DECISION_WORDS[name]).join(', ')}.`
			);
		})
		.filter(Boolean)
		.join(' ');
}
