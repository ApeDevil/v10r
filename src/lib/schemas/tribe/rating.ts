import * as v from 'valibot';
import { CRITIQUE_MAX_LENGTH, MAX_STARS, MIN_STARS } from '#lib/tribe/rating.ts';
import { textBlock, unixLineBreaks } from '../text-rules.ts';
import { tribeCursorSchema, tribeSeedSchema } from './seed.ts';

export const rateSeedSchema = v.object({
	seed: tribeSeedSchema,
	stars: v.pipe(v.number(), v.integer(), v.minValue(MIN_STARS), v.maxValue(MAX_STARS)),
	critique: v.optional(
		v.pipe(v.string(), unixLineBreaks(), v.trim(), v.minLength(1), v.maxLength(CRITIQUE_MAX_LENGTH), textBlock()),
	),
});

export const withdrawRatingSchema = v.object({ seed: tribeSeedSchema });

export const listCritiquesQuerySchema = v.object({
	seed: tribeSeedSchema,
	cursor: v.optional(tribeCursorSchema),
});

export type RateSeedInput = v.InferOutput<typeof rateSeedSchema>;
export type WithdrawRatingInput = v.InferOutput<typeof withdrawRatingSchema>;
export type ListCritiquesQuery = v.InferOutput<typeof listCritiquesQuerySchema>;
