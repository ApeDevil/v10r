#!/usr/bin/env bun
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { DECISION_CATALOG } from '../../pattern-library/architecture-engineering/decision-catalog.ts';
import type { ArchitectureDecision } from '../../pattern-library/architecture-engineering/decision-record.ts';
import * as explore from '../../pattern-library/architecture-engineering/explore.ts';
import * as startingDesign from '../../pattern-library/architecture-engineering/model-from-recommendation.ts';
import {
	UNKNOWN,
	unknownProfile,
	WORKLOAD_FACTOR_IDS,
	WORKLOAD_FACTORS,
	type WorkloadFactor,
	type WorkloadProfile,
} from '../../pattern-library/architecture-engineering/vocabulary.ts';
import { WORKLOAD_EXAMPLES } from '../../pattern-library/architecture-engineering/workload-examples.ts';
import { everyCombinationOfAlternatives, recommendationChoosing } from './starting-designs.ts';

const ENGINE_DIRECTORY = 'pattern-library/architecture-engineering';
const RANDOM_PROFILES = 20_000;
const SYNTHETIC_DECISIONS = 20_000;

type Engine = Pick<typeof explore, 'evaluateDecision' | 'exploreWorkload'> &
	Pick<typeof startingDesign, 'modelFromRecommendation'>;
type Case = (engine: Engine) => unknown;

const currentEngine: Engine = { ...explore, ...startingDesign };

async function engineAt(revision: string): Promise<Engine> {
	const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
	const directory = mkdtempSync(join(tmpdir(), 'engine-equivalence-'));
	try {
		const archive = execFileSync('git', ['archive', revision, ENGINE_DIRECTORY, 'pattern-library/schema.ts'], {
			cwd: root,
			maxBuffer: 64 * 1024 * 1024,
		});
		execFileSync('tar', ['-x', '-C', directory], { input: archive });
		const module = (file: string) => import(join(directory, ENGINE_DIRECTORY, file));
		return { ...(await module('explore.ts')), ...(await module('model-from-recommendation.ts')) };
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
}

function seededRandom(seed: number): () => number {
	let state = seed;
	return () => {
		state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
		return state / 2 ** 32;
	};
}

function valuesRulesTellApart(decision: ArchitectureDecision, factor: WorkloadFactor): string[] {
	const conditions = decision.rules.flatMap((rule) => rule.when[factor] ?? []);
	const named = WORKLOAD_FACTORS[factor].filter((value) => conditions.includes(value));
	const unnamed = WORKLOAD_FACTORS[factor].filter((value) => !conditions.includes(value)).slice(0, 1);
	return [UNKNOWN, ...named, ...unnamed];
}

function* everyDistinctProfile(decision: ArchitectureDecision): Generator<WorkloadProfile> {
	const factors = WORKLOAD_FACTOR_IDS.filter((factor) => decision.rules.some((rule) => rule.when[factor]));
	const values = factors.map((factor) => valuesRulesTellApart(decision, factor));
	const total = values.reduce((product, list) => product * list.length, 1);
	for (let index = 0; index < total; index++) {
		let rest = index;
		const chosen = factors.map((factor, position) => {
			const value = values[position][rest % values[position].length];
			rest = Math.floor(rest / values[position].length);
			return [factor, value];
		});
		yield { ...unknownProfile(), ...Object.fromEntries(chosen) };
	}
}

function* catalogueCases(): Generator<Case> {
	for (const decision of DECISION_CATALOG.decisions) {
		for (const profile of everyDistinctProfile(decision)) yield (engine) => engine.evaluateDecision(decision, profile);
	}
}

function* wholeRecommendationCases(random: () => number): Generator<Case> {
	for (const { profile } of WORKLOAD_EXAMPLES) yield (engine) => engine.exploreWorkload(DECISION_CATALOG, profile);
	for (let index = 0; index < RANDOM_PROFILES; index++) {
		const profile = randomProfile(random);
		yield (engine) => engine.exploreWorkload(DECISION_CATALOG, profile);
	}
}

const pick = <T>(random: () => number, list: readonly T[]): T => list[Math.floor(random() * list.length)];

function randomProfile(random: () => number): WorkloadProfile {
	const values = WORKLOAD_FACTOR_IDS.map((factor) => [factor, pick(random, [UNKNOWN, ...WORKLOAD_FACTORS[factor]])]);
	return Object.fromEntries(values) as WorkloadProfile;
}

function syntheticDecision(random: () => number): ArchitectureDecision {
	const [template] = DECISION_CATALOG.decisions;
	const alternatives = template.alternatives.slice(0, 2 + Math.floor(random() * 3));
	const choices = [...alternatives.map(({ id }) => id), ...(random() < 0.05 ? ['not-an-alternative'] : [])];
	const factors = WORKLOAD_FACTOR_IDS.slice(0, 1 + Math.floor(random() * 4));
	const rules = Array.from({ length: Math.floor(random() * 7) }, (_, index) => ({
		id: `rule-${index}`,
		when: Object.fromEntries(
			factors
				.filter(() => random() < 0.6)
				.map((factor) => [factor, WORKLOAD_FACTORS[factor].filter(() => random() < 0.5)]),
		),
		choose: pick(random, choices),
		because: `reason ${index}`,
	}));
	return { ...template, alternatives, rules, fallback: { choose: pick(random, choices), because: 'fallback reason' } };
}

function* syntheticCases(random: () => number): Generator<Case> {
	for (let index = 0; index < SYNTHETIC_DECISIONS; index++) {
		const decision = syntheticDecision(random);
		const profile = randomProfile(random);
		yield (engine) => engine.evaluateDecision(decision, profile);
	}
}

const PROFILES_THE_DESIGN_TELLS_APART: Partial<WorkloadProfile>[] = [
	{},
	{ compute: 'light', dataOrigin: 'user-device', sensitivity: 'secret' },
	{ compute: 'moderate', workload: 'data-query', sensitivity: 'public' },
	{ compute: 'heavy', dataOrigin: 'user-device', workload: 'media-processing' },
];

function* startingDesignCases(): Generator<Case> {
	for (const chosen of everyCombinationOfAlternatives()) {
		for (const profile of PROFILES_THE_DESIGN_TELLS_APART) {
			const recommendation = recommendationChoosing(chosen, profile);
			yield (engine) => engine.modelFromRecommendation(recommendation);
		}
	}
}

function* undecidedDesignCases(): Generator<Case> {
	for (const { profile } of WORKLOAD_EXAMPLES) {
		const recommendation = explore.exploreWorkload(DECISION_CATALOG, profile);
		for (let absent = 0; absent < 2 ** recommendation.outcomes.length; absent++) {
			const outcomes = recommendation.outcomes.filter((_, index) => (absent & (1 << index)) === 0);
			yield (engine) => engine.modelFromRecommendation({ ...recommendation, outcomes }, 'named', 'Named');
		}
	}
}

function answer(engine: Engine, run: Case): unknown {
	try {
		return run(engine);
	} catch (error) {
		return { refused: String(error) };
	}
}

const same = (a: unknown, b: unknown) => isDeepStrictEqual(a, b) && JSON.stringify(a) === JSON.stringify(b);

const revision = process.argv[2];
if (!revision) {
	console.error('usage: bun scripts/architecture/engine-equivalence.ts <git revision to compare with>');
	process.exit(2);
}
const earlierEngine = await engineAt(revision);
const random = seededRandom(422);
const groups = {
	'every distinct profile of each decision': catalogueCases(),
	'whole recommendations': wholeRecommendationCases(random),
	'synthetic decisions': syntheticCases(random),
	'starting designs, every combination of alternatives': startingDesignCases(),
	'starting designs, every subset of decisions made': undecidedDesignCases(),
};
let differing = 0;
for (const [name, cases] of Object.entries(groups)) {
	let compared = 0;
	let different = 0;
	for (const run of cases) {
		compared++;
		if (!same(answer(earlierEngine, run), answer(currentEngine, run))) different++;
	}
	console.log(`${name}: ${compared} compared, ${different} different`);
	differing += different;
}
process.exit(differing === 0 ? 0 : 1);
