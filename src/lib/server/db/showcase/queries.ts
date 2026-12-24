import { and, desc, gt, isNull, lte, or } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { temporalRecord } from '#lib/server/db/schema/index.ts';

/** Records valid at one instant. A period includes its start and excludes its end; a bare date means midnight UTC. */
export async function queryTemporalAt(date: string) {
	const instant = new Date(date);
	return db
		.select()
		.from(temporalRecord)
		.where(
			and(
				lte(temporalRecord.validFrom, instant),
				or(isNull(temporalRecord.validTo), gt(temporalRecord.validTo, instant)),
			),
		)
		.orderBy(desc(temporalRecord.validFrom));
}
