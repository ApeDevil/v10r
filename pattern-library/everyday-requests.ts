import everydayJson from './everyday-requests.json';
import { stem } from './search.ts';

export interface EverydaySet {
	id: string;
	title: string;
	phrases: readonly string[];
	records: readonly string[];
}

interface RecordAsk {
	record: string;
	also?: readonly string[];
	phrases: readonly string[];
}

interface SharedTopic {
	phrases: readonly string[];
	records: readonly string[];
}

interface UncoveredTopic {
	topic: string;
	phrases: readonly string[];
	nearest: readonly string[];
}

export interface EverydayTable {
	asks: readonly RecordAsk[];
	topics: readonly SharedTopic[];
	sets: readonly EverydaySet[];
	uncovered: readonly UncoveredTopic[];
}

export type EverydayReading =
	| { kind: 'record'; phrase: string; records: readonly string[] }
	| { kind: 'topic'; phrase: string; records: readonly string[] }
	| { kind: 'set'; phrase: string; records: readonly string[]; set: EverydaySet }
	| { kind: 'uncovered'; phrase: string; records: readonly string[]; topic: string };

export const EVERYDAY_REQUESTS: EverydayTable = everydayJson;

const words = (list: string): ReadonlySet<string> => new Set(list.split(' '));
const FUNCTION_WORDS = words(
	'a an the my our your their this that these for to of and with i we you me us it is are be can could should would will do does ' +
		'want wants wanted need needs like please how add adding build building create creating make making have having get use using set',
);
const PROJECT_WORDS = words(
	'website websites site sites web app apps application applications page pages project feature features support system simple basic new some',
);

function keyOf(text: string, skipped: readonly ReadonlySet<string>[]): string {
	const said = text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
	const kept = said.filter((word) => !skipped.some((list) => list.has(word)));
	return [...new Set(kept.map(stem))].sort().join(' ');
}

export const fullKey = (text: string): string => keyOf(text, [FUNCTION_WORDS]);
export const topicKey = (text: string): string => keyOf(text, [FUNCTION_WORDS, PROJECT_WORDS]);

interface EverydayIndex {
	full: ReadonlyMap<string, EverydayReading>;
	topic: ReadonlyMap<string, EverydayReading>;
}

export function everydayReadings(table: EverydayTable): EverydayReading[] {
	return [
		...table.asks.flatMap(({ record, also = [], phrases }) =>
			phrases.map((phrase): EverydayReading => ({ kind: 'record', phrase, records: [record, ...also] })),
		),
		...table.topics.flatMap(({ phrases, records }) =>
			phrases.map((phrase): EverydayReading => ({ kind: 'topic', phrase, records })),
		),
		...table.sets.flatMap((set) =>
			set.phrases.map((phrase): EverydayReading => ({ kind: 'set', phrase, records: set.records, set })),
		),
		...table.uncovered.flatMap(({ topic, phrases, nearest }) =>
			phrases.map((phrase): EverydayReading => ({ kind: 'uncovered', phrase, records: nearest, topic })),
		),
	];
}

let compiled: EverydayIndex | undefined;

function index(): EverydayIndex {
	if (compiled) return compiled;
	const full = new Map<string, EverydayReading>();
	const topic = new Map<string, EverydayReading>();
	for (const reading of everydayReadings(EVERYDAY_REQUESTS)) {
		full.set(fullKey(reading.phrase), reading);
		const key = topicKey(reading.phrase);
		if (key !== '' && !topic.has(key)) topic.set(key, reading);
	}
	compiled = { full, topic };
	return compiled;
}

export function everydayReading(request: string): EverydayReading | undefined {
	const { full, topic } = index();
	const key = topicKey(request);
	return full.get(fullKey(request)) ?? (key === '' ? undefined : (full.get(key) ?? topic.get(key)));
}

export function nearestToUncoveredPart(request: string): ReadonlySet<string> {
	const asked = new Set(fullKey(request).split(' '));
	return new Set(
		EVERYDAY_REQUESTS.uncovered
			.filter(({ phrases }) =>
				phrases.some((phrase) => {
					const key = fullKey(phrase).split(' ');
					return key.length > 1 && key.every((word) => asked.has(word));
				}),
			)
			.flatMap(({ nearest }) => nearest),
	);
}

export function setsNamedBy(request: string): EverydaySet[] {
	const asked = topicKey(request).split(' ').filter(Boolean);
	if (asked.length === 0) return [];
	return EVERYDAY_REQUESTS.sets.filter((set) =>
		[set.title, ...set.phrases].some((phrase) => {
			const key = fullKey(phrase).split(' ');
			return asked.every((word) => key.includes(word));
		}),
	);
}
