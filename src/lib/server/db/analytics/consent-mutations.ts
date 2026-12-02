/**
 * Consent audit trail — records every consent grant and change (a withdrawal is a `change` to a
 * lower tier).
 */

import { db } from '#lib/server/db/index.ts';
import { consentEvents } from '#lib/server/db/schema/analytics/index.ts';
import type { ConsentTier } from '#lib/types/db-enums.ts';

export async function recordConsentEvent(event: {
	visitorId: string;
	action: 'grant' | 'change';
	tierBefore: ConsentTier | null;
	tierAfter: ConsentTier;
	uaHash?: string;
}) {
	await db.insert(consentEvents).values({
		visitorId: event.visitorId,
		action: event.action,
		tierBefore: event.tierBefore ?? null,
		tierAfter: event.tierAfter,
		uaHash: event.uaHash ?? null,
	});
}
