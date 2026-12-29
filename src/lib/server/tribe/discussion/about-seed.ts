import { and, eq } from 'drizzle-orm';
import { tribe } from '#lib/server/db/schema/tribe/index.ts';
import type { TribeSeed } from '#lib/tribe/seed.ts';

export const isAbout = (seed: TribeSeed) => and(eq(tribe.seedType, seed.type), eq(tribe.seedId, seed.id));
