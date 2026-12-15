import { lt } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { session } from '#lib/server/db/schema/auth/_better-auth.ts';
import { sweepExpiredDemoState } from '#lib/server/showcases/cross-device/index.ts';

export async function sessionCleanup(): Promise<number> {
	const deleted = await db.delete(session).where(lt(session.expiresAt, new Date())).returning({ id: session.id });

	return deleted.length + (await sweepExpiredDemoState());
}
