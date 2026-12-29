import { ServerError } from '#lib/server/errors/index.ts';
import type { TribeAction } from '#lib/tribe/action.ts';
import type { AgeLevel } from '#lib/tribe/age.ts';
import type { TribeSeed } from '#lib/tribe/seed.ts';

export interface SeedDescription {
	title: string;
	href: string;
	authorId: string | null;
	authorAgeLevel: AgeLevel;
}

export interface SeedType {
	type: string;
	actions: readonly TribeAction[];
	describe(seedIds: readonly string[], locale: string): Promise<ReadonlyMap<string, SeedDescription>>;
}

const REFUSAL_STATUS = { unknown_seed_type: 400, action_not_enabled: 403, seed_not_found: 404 } as const;

export type SeedRefusal = keyof typeof REFUSAL_STATUS;

export class SeedRefusedError extends ServerError {
	constructor(readonly refusal: SeedRefusal) {
		super(refusal, `Seed refused: ${refusal}`);
		this.name = 'SeedRefusedError';
	}

	override toStatus(): number {
		return REFUSAL_STATUS[this.refusal];
	}
}

export interface SeedTypes {
	get(type: string): SeedType | undefined;
	admit(seed: TribeSeed, action: TribeAction, locale: string): Promise<SeedDescription>;
}

export function createSeedTypes(allowed: readonly SeedType[]): SeedTypes {
	const byType = new Map(allowed.map((seedType) => [seedType.type, seedType]));
	if (byType.size !== allowed.length) throw new Error('A seed type is registered twice');

	return {
		get: (type) => byType.get(type),
		async admit(seed, action, locale) {
			const seedType = byType.get(seed.type);
			if (!seedType) throw new SeedRefusedError('unknown_seed_type');
			if (!seedType.actions.includes(action)) throw new SeedRefusedError('action_not_enabled');
			const description = (await seedType.describe([seed.id], locale)).get(seed.id);
			if (!description) throw new SeedRefusedError('seed_not_found');
			return description;
		},
	};
}
