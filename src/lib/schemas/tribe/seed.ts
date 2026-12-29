import * as v from 'valibot';
import { SEED_ID_MAX_LENGTH, SEED_TYPE_MAX_LENGTH } from '#lib/tribe/seed.ts';

export const seedTypeSchema = v.pipe(
	v.string(),
	v.maxLength(SEED_TYPE_MAX_LENGTH),
	v.regex(/^[a-z][a-z0-9-]*$/, 'Invalid seed type'),
);

export const seedIdSchema = v.pipe(
	v.string(),
	v.maxLength(SEED_ID_MAX_LENGTH),
	v.regex(/^[A-Za-z0-9._:/-]+$/, 'Invalid seed id'),
);

export const tribeSeedSchema = v.object({ type: seedTypeSchema, id: seedIdSchema });

export const tribeCursorSchema = v.pipe(v.string(), v.maxLength(512), v.regex(/^[A-Za-z0-9_-]+$/, 'Invalid cursor'));
