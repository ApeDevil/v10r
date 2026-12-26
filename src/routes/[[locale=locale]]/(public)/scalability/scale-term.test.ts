import { describe, expect, it } from 'vitest';
import prices from '#lib/ced/prices.json' with { type: 'json' };
import { defaultSetting, GROWTH_STEPS, readSetting } from '#lib/scalability/bottleneck-laboratory.ts';
import { DEMAND_BOUNDS, DEMAND_MIX_EXAMPLES, demandProblems, WORKLOAD_CLASSES } from '#lib/scalability/demand-mix.ts';
import { EVALUATION_LIMITS } from '#lib/scalability/scale-evaluation.ts';
import { catalogueTerms, SCALE_MODEL_CATALOGUE } from '#lib/server/doctrine-translation/index.ts';
import {
	capacityTransitions,
	NODE_KINDS,
	PROVIDER_ALLOWANCES,
	REFERENCE_ARCHITECTURE_IDS,
	referenceArchitectures,
} from '#patterns/architecture-engineering/index.ts';
import { scaleTerm } from './scale-term';

function shownByTheModel(): Set<string> {
	const shown = new Set<string>();
	const add = (...texts: (string | null | undefined)[]) => {
		for (const text of texts) if (text) shown.add(text);
	};
	for (const { model, flows } of referenceArchitectures())
		add(...model.nodes.map((node) => node.label), flows.request, flows.data, flows.compute);
	add(...Object.values(NODE_KINDS).map((kind) => kind.label), ...EVALUATION_LIMITS);
	for (const { criteria } of capacityTransitions())
		for (const criterion of criteria) add(criterion.signal, criterion.range?.unit);
	for (const allowance of PROVIDER_ALLOWANCES) add(allowance.resource, allowance.unit, allowance.whenSpent);
	const setting = defaultSetting();
	for (const architecture of REFERENCE_ARCHITECTURE_IDS)
		for (const example of DEMAND_MIX_EXAMPLES)
			for (const growth of GROWTH_STEPS)
				for (const hosts of [setting.hosts, 1, 3]) {
					const { evaluation } = readSetting({ ...setting, architecture, example: example.id, growth, hosts }, prices);
					if (!evaluation) continue;
					for (const resource of evaluation.capacity.resources) add(resource.label, resource.used.unit);
					for (const spent of evaluation.resilience.spent) add(spent.whenSpent);
					for (const failure of evaluation.resilience.failureCases) add(failure.note);
				}
	const { monthly, peakToAverage } = DEMAND_MIX_EXAMPLES[0].mix;
	const hosted = referenceArchitectures().find((architecture) => architecture.standing.hostsPerRegion > 0);
	if (!hosted) throw new Error('No reference architecture has standing hosts');
	const levers = Object.keys(DEMAND_BOUNDS).filter((lever) => lever !== 'monthly' && lever !== 'peakToAverage');
	for (const wrong of [Number.NaN, -1]) {
		const everyClass = Object.fromEntries(WORKLOAD_CLASSES.map((workload) => [workload, wrong])) as typeof monthly;
		const everyLever = Object.fromEntries(levers.map((lever) => [lever, wrong]));
		for (const problem of demandProblems(hosted, { monthly: everyClass, peakToAverage: wrong }, everyLever))
			add(problem.message);
	}
	expect(peakToAverage).toBeGreaterThan(0);
	return shown;
}

describe('the scale model in the page’s language', () => {
	const shown = shownByTheModel();

	it.each(['de', 'ru'] as const)('has a translation for every word the model shows (%s)', (locale) => {
		const terms = catalogueTerms(SCALE_MODEL_CATALOGUE, locale);
		const known = (text: string) => text in terms || text.replace(/\d+/g, '#') in terms;
		expect([...shown].filter((text) => !known(text))).toEqual([]);
		for (const text of shown) expect(scaleTerm(terms, text)).not.toContain('#');
	});

	it('holds no translation the model no longer shows', () => {
		const used = new Set([...shown].flatMap((text) => [text, text.replace(/\d+/g, '#')]));
		expect(Object.keys(SCALE_MODEL_CATALOGUE).filter((english) => !used.has(english))).toEqual([]);
	});

	it('writes the figures of a sentence back in their order', () => {
		const terms = { 'between # and #': 'zwischen # und #' };
		expect(scaleTerm(terms, 'between 1 and 730')).toBe('zwischen 1 und 730');
		expect(scaleTerm(terms, 'something else')).toBe('something else');
	});
});
