import type { AgeLevel } from '#lib/tribe/age.ts';

export interface AgeProof {
	provenAgeLevel(personId: string): Promise<AgeLevel | null>;
}
