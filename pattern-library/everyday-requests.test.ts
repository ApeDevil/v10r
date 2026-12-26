import { describe, expect, it } from 'vitest';
import { REGISTRY } from '../src/lib/server/patterns/registry.ts';
import benchJson from './bench/everyday-requests.json';
import { EVERYDAY_REQUESTS, everydayReading, everydayReadings, fullKey, topicKey } from './everyday-requests.ts';
import { select } from './planner.ts';
import { recommendPlan, searchPatterns } from './query.ts';
import { scorePatterns } from './search.ts';

const IDS = new Set(REGISTRY.patterns.map((pattern) => pattern.id));
const READINGS = everydayReadings(EVERYDAY_REQUESTS);

const HELD_SEARCH = 54;
const HELD_PLANS = 51;

const firstFound = (request: string) => {
	const [first] = scorePatterns(request, REGISTRY.patterns);
	return first && first.strength !== 'weak' ? first.pattern.id : undefined;
};

describe('the everyday-request table', () => {
	it('names only records the registry has, and no record twice in one entry', () => {
		for (const { phrase, records } of READINGS) {
			expect(
				records.filter((id) => !IDS.has(id)),
				phrase,
			).toEqual([]);
			expect(new Set(records).size, phrase).toBe(records.length);
		}
	});

	it('reads each phrase in one way only', () => {
		const phrases = READINGS.map((reading) => fullKey(reading.phrase));
		expect(phrases.filter((key, at) => phrases.indexOf(key) !== at)).toEqual([]);
		for (const reading of READINGS) expect(everydayReading(reading.phrase)).toMatchObject({ phrase: reading.phrase });
	});

	it('lets no two entries claim the same request once words like "website" are left out', () => {
		const owners = new Map<string, string>();
		for (const { kind, phrase, records } of READINGS) {
			const key = topicKey(phrase);
			if (kind === 'set' || key === '' || key !== fullKey(phrase)) continue;
			expect(owners.get(key) ?? records.join(), phrase).toBe(records.join());
			owners.set(key, records.join());
		}
	});

	it('keeps a topic open between several records', () => {
		for (const { phrases, records } of EVERYDAY_REQUESTS.topics) {
			expect(records.length).toBeGreaterThan(1);
			for (const phrase of phrases) expect(select(REGISTRY, phrase).status, phrase).toBe('ambiguous');
		}
	});

	it('calls no declared capability uncovered', () => {
		const declared = new Set(REGISTRY.patterns.flatMap((pattern) => pattern.capabilities.map(fullKey)));
		for (const { phrases } of EVERYDAY_REQUESTS.uncovered) {
			expect(phrases.filter((phrase) => declared.has(fullKey(phrase)))).toEqual([]);
		}
	});

	it('leaves an exact id or title a strict lookup', () => {
		for (const pattern of REGISTRY.patterns) {
			expect(select(REGISTRY, pattern.id)).toMatchObject({ status: 'selected', chosen: { id: pattern.id } });
		}
	});
});

describe('54 everyday requests, written before the table', () => {
	it(`finds the right record first for at least ${HELD_SEARCH}`, () => {
		const missed = benchJson.requests.filter(({ request, first }) => {
			const found = firstFound(request);
			return first.length === 0 ? found !== undefined : !found || !(first as string[]).includes(found);
		});
		expect(benchJson.requests.length - missed.length, JSON.stringify(missed)).toBeGreaterThanOrEqual(HELD_SEARCH);
	});

	it(`plans the right record for at least ${HELD_PLANS}`, () => {
		const missed = benchJson.requests.filter(({ request, first }) => {
			const selection = select(REGISTRY, request);
			const chosen = selection.status === 'selected' ? selection.chosen.id : undefined;
			return first.length === 0 ? chosen !== undefined : !chosen || !(first as string[]).includes(chosen);
		});
		expect(benchJson.requests.length - missed.length, JSON.stringify(missed)).toBeGreaterThanOrEqual(HELD_PLANS);
	});
});

describe('the requests of the report', () => {
	it.each([
		['multi language website', 'locale-routing'],
		['internationalization', 'locale-routing'],
		['payment', 'one-time-payment'],
		['authentication', 'passwordless-auth'],
		['user login', 'passwordless-auth'],
		['dark mode', 'visitor-style-resolution'],
		['contact form', 'schema-validated-forms'],
		['blog', 'blog-engine'],
	])('"%s" finds %s first and plans it with steps', (request, id) => {
		expect(firstFound(request)).toBe(id);
		const plan = recommendPlan(REGISTRY, { capabilities: [request] });
		expect(plan.ok).toBe(true);
		expect(plan.text).toContain(`(\`${id}\`)`);
		expect(plan.text).toContain('### 1. Implement');
	});

	it.each(
		EVERYDAY_REQUESTS.sets.map((set) => [set.phrases[0], set.records] as const),
	)('plans every record of the ready-made set "%s"', (phrase, records) => {
		const plan = recommendPlan(REGISTRY, { capabilities: [phrase] });
		for (const id of records) expect(plan.text).toContain(`(\`${id}\`)`);
	});

	it('says what no record covers and names the nearest', () => {
		const answer = searchPatterns(REGISTRY, { query: 'newsletter' });
		expect(answer.ok).toBe(false);
		expect(answer.text).toMatch(/^No record covers "newsletter"/);
		expect(answer.text).toContain('`notification-channels`');
	});

	it('shows the ready-made sets in the category map', () => {
		const map = searchPatterns(REGISTRY, { query: '*' }).text;
		for (const set of EVERYDAY_REQUESTS.sets) expect(map).toContain(`"${set.phrases[0]}"`);
	});
});
