import * as v from 'valibot';
import { AGE_LEVELS, VOTABLE_AGE_LEVELS } from '#lib/tribe/age.ts';
import { DECISION_EXPLANATION_MAX_LENGTH } from '#lib/tribe/reporting.ts';
import { textBlock, unixLineBreaks } from '../text-rules.ts';
import { tribeSeedSchema } from './seed.ts';

export const castAgeVoteSchema = v.object({
	seed: tribeSeedSchema,
	ageLevel: v.picklist(VOTABLE_AGE_LEVELS, 'Invalid age level'),
});

export const withdrawAgeVoteSchema = v.object({ seed: tribeSeedSchema });

export const undoAgeRaiseSchema = v.object({
	seed: tribeSeedSchema,
	ageLevel: v.picklist(AGE_LEVELS, 'Invalid age level'),
	explanation: v.pipe(
		v.string(),
		unixLineBreaks(),
		v.trim(),
		v.minLength(1),
		v.maxLength(DECISION_EXPLANATION_MAX_LENGTH),
		textBlock(),
	),
});

export type CastAgeVoteInput = v.InferOutput<typeof castAgeVoteSchema>;
export type WithdrawAgeVoteInput = v.InferOutput<typeof withdrawAgeVoteSchema>;
export type UndoAgeRaiseInput = v.InferOutput<typeof undoAgeRaiseSchema>;
