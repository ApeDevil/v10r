import * as v from 'valibot';
import { TRIBE_COUNTS_PER_REQUEST, TRIBE_POST_MAX_LENGTH } from '#lib/tribe/discussion.ts';
import { clientNonceSchema } from '../blog/comments.ts';
import { textBlock, unixLineBreaks } from '../text-rules.ts';
import { seedIdSchema, seedTypeSchema, tribeCursorSchema, tribeSeedSchema } from './seed.ts';

const tribePostBodySchema = v.pipe(
	v.string(),
	unixLineBreaks(),
	v.trim(),
	v.minLength(1),
	v.maxLength(TRIBE_POST_MAX_LENGTH),
	textBlock(),
);

export const createTribePostSchema = v.object({
	seed: tribeSeedSchema,
	body: tribePostBodySchema,
	clientNonce: clientNonceSchema,
});

export const editTribePostSchema = v.object({ body: tribePostBodySchema });

export const listTribePostsQuerySchema = v.object({
	seed: tribeSeedSchema,
	cursor: v.optional(tribeCursorSchema),
});

export const tribeMembershipSchema = v.object({ seed: tribeSeedSchema });

export const tribeCountsQuerySchema = v.object({
	seedType: seedTypeSchema,
	seedIds: v.pipe(v.array(seedIdSchema), v.minLength(1), v.maxLength(TRIBE_COUNTS_PER_REQUEST)),
});

export type CreateTribePostInput = v.InferOutput<typeof createTribePostSchema>;
export type EditTribePostInput = v.InferOutput<typeof editTribePostSchema>;
export type ListTribePostsQuery = v.InferOutput<typeof listTribePostsQuerySchema>;
export type TribeMembershipInput = v.InferOutput<typeof tribeMembershipSchema>;
export type TribeCountsQuery = v.InferOutput<typeof tribeCountsQuerySchema>;
