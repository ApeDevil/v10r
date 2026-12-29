import * as v from 'valibot';
import { tribeCursorSchema, tribeSeedSchema } from './seed.ts';

export const followTribeSchema = v.object({ seed: tribeSeedSchema, isFollowing: v.boolean() });

export const listJoinedTribesQuerySchema = v.object({ cursor: v.optional(tribeCursorSchema) });

export type FollowTribeInput = v.InferOutput<typeof followTribeSchema>;
export type ListJoinedTribesQuery = v.InferOutput<typeof listJoinedTribesQuerySchema>;
