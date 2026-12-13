/**
 * Consent audit trail — records every consent grant and change (a withdrawal is a `change` to a
 * lower tier).
 */

import { db } from '#lib/server/db/index.ts';
import { consentEvents } from '#lib/server/db/schema/analytics/index.ts';
import type { ConsentTier } from '#lib/types/db-enums.ts';

export async function recordConsentEvent(event: {
	action: 'grant' | 'change';
	tierBefore: ConsentTier | null;
	tierAfter: ConsentTier;
}) {
	await db.insert(consentEvents).values({
		action: event.action,
		tierBefore: event.tierBefore ?? null,
		tierAfter: event.tierAfter,
	});
}
