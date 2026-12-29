import { eq, sql } from 'drizzle-orm';
import { recordAuditEvent } from '#lib/server/admin/index.ts';
import { createId } from '#lib/server/db/id.ts';
import { db } from '#lib/server/db/index.ts';
import { tribe, tribeDecision } from '#lib/server/db/schema/tribe/index.ts';
import { ServerError } from '#lib/server/errors/index.ts';
import type { AgeLevel } from '#lib/tribe/age.ts';
import type { TribeSeed } from '#lib/tribe/seed.ts';
import { seedIs } from './community-age-level.ts';

export class NoAgeRaiseError extends ServerError {
	constructor() {
		super('no_age_raise', 'The community has not raised this seed above that age level.');
		this.name = 'NoAgeRaiseError';
	}

	override toStatus(): number {
		return 409;
	}
}

export async function undoAgeRaise(undo: {
	seed: TribeSeed;
	ageLevel: AgeLevel;
	explanation: string;
	actor: { id: string; email: string };
	ipAddress?: string;
}): Promise<void> {
	await db.transaction(async (tx) => {
		const [raised] = await tx
			.select({ id: tribe.id, communityAgeLevel: tribe.communityAgeLevel })
			.from(tribe)
			.where(seedIs(undo.seed))
			.for('no key update');
		if (!raised || raised.communityAgeLevel <= undo.ageLevel) throw new NoAgeRaiseError();

		await tx.update(tribe).set({ communityAgeLevel: undo.ageLevel }).where(eq(tribe.id, raised.id));
		await tx.insert(tribeDecision).values({
			id: createId.tribeDecision(),
			tribeId: raised.id,
			type: 'age_undo',
			decidedBy: undo.actor.id,
			decidedByAttribution: 'known',
			decidedAt: sql`clock_timestamp()`,
			explanation: undo.explanation,
			ageLevel: undo.ageLevel,
		});
		await recordAuditEvent(
			{
				actorId: undo.actor.id,
				actorEmail: undo.actor.email,
				action: 'tribe.age.undo',
				targetType: 'tribe',
				targetId: raised.id,
				detail: { from: raised.communityAgeLevel, to: undo.ageLevel },
				ipAddress: undo.ipAddress,
			},
			tx,
		);
	});
}
