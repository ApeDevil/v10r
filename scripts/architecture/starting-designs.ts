import { DECISION_CATALOG } from '../../pattern-library/architecture-engineering/decision-catalog.ts';
import {
	type ArchitectureRecommendation,
	exploreWorkload,
} from '../../pattern-library/architecture-engineering/explore.ts';
import { unknownProfile, type WorkloadProfile } from '../../pattern-library/architecture-engineering/vocabulary.ts';

export type ChosenAlternatives = Record<string, string>;

export function recommendationChoosing(
	chosen: ChosenAlternatives,
	profile: Partial<WorkloadProfile>,
): ArchitectureRecommendation {
	const recommendation = exploreWorkload(DECISION_CATALOG, { ...unknownProfile(), ...profile });
	const outcomes = recommendation.outcomes.map((outcome) => {
		const alternatives = [outcome.chosen, ...outcome.alternatives.map(({ alternative }) => alternative)];
		const chosenHere = alternatives.find(({ id }) => id === chosen[outcome.decision]);
		return { ...outcome, chosen: chosenHere ?? outcome.chosen };
	});
	return { ...recommendation, outcomes };
}

export function* everyCombinationOfAlternatives(): Generator<ChosenAlternatives> {
	const { decisions } = DECISION_CATALOG;
	const total = decisions.reduce((product, { alternatives }) => product * alternatives.length, 1);
	for (let index = 0; index < total; index++) {
		let rest = index;
		yield Object.fromEntries(
			decisions.map(({ id, alternatives }) => {
				const alternative = alternatives[rest % alternatives.length];
				rest = Math.floor(rest / alternatives.length);
				return [id, alternative.id];
			}),
		);
	}
}
