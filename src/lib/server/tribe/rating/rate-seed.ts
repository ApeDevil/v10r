import { and, eq, sql } from 'drizzle-orm';
import { createId } from '#lib/server/db/id.ts';
import { type DbHandle, db } from '#lib/server/db/index.ts';
import { tribe, tribeRating } from '#lib/server/db/schema/tribe/index.ts';
import { ServerError } from '#lib/server/errors/index.ts';
import { joinTribe, openTribe } from '#lib/server/tribe/open-tribe.ts';
import type { TribeSeed } from '#lib/tribe/seed.ts';

export class CritiqueModeratedError extends ServerError {
	constructor() {
		super('critique_moderated', 'A hidden or removed critique cannot be changed');
		this.name = 'CritiqueModeratedError';
	}

	override toStatus(): number {
		return 409;
	}
}

interface SeedRating {
	seed: TribeSeed;
	userId: string;
	stars: number;
	critique?: string;
}

async function moveRatingTotals(tx: DbHandle, tribeId: string, change: { count: number; stars: number }) {
	await tx
		.update(tribe)
		.set({
			ratingCount: sql`${tribe.ratingCount} + ${change.count}`,
			ratingTotal: sql`${tribe.ratingTotal} + ${change.stars}`,
		})
		.where(eq(tribe.id, tribeId));
}

export async function rateSeed({ seed, userId, stars, critique }: SeedRating): Promise<void> {
	await db.transaction(async (tx) => {
		const tribeId = await openTribe(tx, seed);
		await joinTribe(tx, tribeId, userId);
		const ownRating = and(eq(tribeRating.tribeId, tribeId), eq(tribeRating.userId, userId));
		const [held] = await tx
			.select({ stars: tribeRating.stars, critique: tribeRating.critique, status: tribeRating.critiqueStatus })
			.from(tribeRating)
			.where(ownRating);
		const isModerated = held !== undefined && held.status !== 'visible';
		if (isModerated && critique !== undefined && critique !== held.critique) throw new CritiqueModeratedError();

		const words = isModerated ? held.critique : (critique ?? null);
		if (held?.stars === stars && held.critique === words) return;

		const now = new Date();
		if (held) {
			await tx.update(tribeRating).set({ stars, critique: words, updatedAt: now }).where(ownRating);
		} else {
			await tx
				.insert(tribeRating)
				.values({ id: createId.tribeRating(), tribeId, userId, stars, critique: words, updatedAt: now });
		}
		await moveRatingTotals(tx, tribeId, { count: held ? 0 : 1, stars: stars - (held?.stars ?? 0) });

		const isFirstCritique = words !== null && !held?.critique;
		if (isFirstCritique) await tx.update(tribe).set({ lastActivityAt: now }).where(eq(tribe.id, tribeId));
	});
}

export async function withdrawRating({ seed, userId }: { seed: TribeSeed; userId: string }): Promise<void> {
	await db.transaction(async (tx) => {
		const [open] = await tx
			.select({ id: tribe.id })
			.from(tribe)
			.where(and(eq(tribe.seedType, seed.type), eq(tribe.seedId, seed.id)))
			.for('no key update');
		if (!open) return;
		const [withdrawn] = await tx
			.delete(tribeRating)
			.where(and(eq(tribeRating.tribeId, open.id), eq(tribeRating.userId, userId)))
			.returning({ stars: tribeRating.stars });
		if (withdrawn) await moveRatingTotals(tx, open.id, { count: -1, stars: -withdrawn.stars });
	});
}
