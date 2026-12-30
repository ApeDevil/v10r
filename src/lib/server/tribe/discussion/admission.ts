import type { TribeSeed } from '#lib/tribe/seed.ts';
import { admitTribeReader } from '../age/index.ts';
import { registeredSeedTypes } from '../registered-seed-types.ts';

export interface TribeReader {
	viewerId: string | null;
	locale: string;
}

export async function admitToDiscussion(seed: TribeSeed, { viewerId, locale }: TribeReader): Promise<void> {
	const { authorAgeLevel } = await registeredSeedTypes.admit(seed, 'discussion', locale);
	await admitTribeReader({ seed, authorAgeLevel, viewerId });
}
