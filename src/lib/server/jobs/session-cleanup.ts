import { lt } from 'drizzle-orm';
import { DEVICE_SIGN_IN_RETENTION_MS } from '#lib/server/auth/config.ts';
import { db } from '#lib/server/db/index.ts';
import { deviceSignIn, session } from '#lib/server/db/schema/auth/index.ts';
import { sweepExpiredDemoState } from '#lib/server/showcases/cross-device/index.ts';

export async function sessionCleanup(now = new Date()): Promise<number> {
	const deleted = await db.delete(session).where(lt(session.expiresAt, now)).returning({ id: session.id });
	const deviceSignIns = await db
		.delete(deviceSignIn)
		.where(lt(deviceSignIn.expiresAt, new Date(now.getTime() - DEVICE_SIGN_IN_RETENTION_MS)))
		.returning({ id: deviceSignIn.id });

	return deleted.length + deviceSignIns.length + (await sweepExpiredDemoState());
}
