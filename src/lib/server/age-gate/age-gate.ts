import { describeFailure, logRepeatedFailure, ServerError } from '#lib/server/errors/index.ts';
import type { AgeLevel } from '#lib/tribe/age.ts';
import { connectedAgeProof } from './connected-age-proof.ts';

export const UNPROVEN_AGE_LEVEL = 16 satisfies AgeLevel;

export class AgeRestrictedError extends ServerError {
	constructor() {
		super('age_restricted', 'This content is withheld because of its age level.');
		this.name = 'AgeRestrictedError';
	}

	override toStatus(): number {
		return 403;
	}
}

export async function highestAdmittedAgeLevel(viewerId: string | null): Promise<AgeLevel> {
	if (!viewerId) return UNPROVEN_AGE_LEVEL;
	try {
		return (await connectedAgeProof.provenAgeLevel(viewerId)) ?? UNPROVEN_AGE_LEVEL;
	} catch (error) {
		logRepeatedFailure('age-proof', () => `[age-gate] age proof failed: ${describeFailure(error)}`);
		return UNPROVEN_AGE_LEVEL;
	}
}

export function admitsAgeLevel(ageLevel: AgeLevel, highestAdmitted: AgeLevel): boolean {
	return ageLevel <= highestAdmitted;
}

export async function requireAgeAdmission(ageLevel: AgeLevel, viewerId: string | null): Promise<void> {
	if (!admitsAgeLevel(ageLevel, await highestAdmittedAgeLevel(viewerId))) throw new AgeRestrictedError();
}

export async function withoutAgeRestricted<Item>(
	items: readonly Item[],
	ageLevelOf: (item: Item) => AgeLevel,
	viewerId: string | null,
): Promise<Item[]> {
	const highestAdmitted = await highestAdmittedAgeLevel(viewerId);
	return items.filter((item) => admitsAgeLevel(ageLevelOf(item), highestAdmitted));
}
