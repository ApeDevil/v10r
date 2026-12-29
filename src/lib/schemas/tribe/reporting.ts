import * as v from 'valibot';
import {
	ADMIN_CONTENT_DECISIONS,
	APPEAL_MAX_LENGTH,
	DECISION_EXPLANATION_MAX_LENGTH,
	REPORT_NOTE_MAX_LENGTH,
	TRIBE_REPORT_REASONS,
} from '#lib/tribe/reporting.ts';
import { textBlock, unixLineBreaks } from '../text-rules.ts';
import { tribeSeedSchema } from './seed.ts';

const rowIdSchema = v.pipe(v.string(), v.maxLength(32), v.regex(/^[a-z]{3}_[0-9a-f]+$/, 'Invalid id'));

const plainText = (maxLength: number) =>
	v.pipe(v.string(), unixLineBreaks(), v.trim(), v.minLength(1), v.maxLength(maxLength), textBlock());

const postTargetSchema = v.object({ kind: v.literal('post'), postId: rowIdSchema });
const critiqueTargetSchema = v.object({ kind: v.literal('critique'), ratingId: rowIdSchema });

export const tribeReportTargetSchema = v.variant('kind', [
	v.object({ kind: v.literal('seed') }),
	postTargetSchema,
	critiqueTargetSchema,
]);

export const decisionNoticeQuerySchema = v.variant('kind', [postTargetSchema, critiqueTargetSchema]);

export const fileTribeReportSchema = v.object({
	seed: tribeSeedSchema,
	target: tribeReportTargetSchema,
	reason: v.picklist(TRIBE_REPORT_REASONS, 'Invalid reason'),
	note: v.optional(plainText(REPORT_NOTE_MAX_LENGTH)),
});

export const appealDecisionSchema = v.object({
	decisionId: rowIdSchema,
	appeal: plainText(APPEAL_MAX_LENGTH),
});

export const decideReportSchema = v.pipe(
	v.object({
		seed: tribeSeedSchema,
		target: tribeReportTargetSchema,
		type: v.picklist(ADMIN_CONTENT_DECISIONS, 'Invalid decision'),
		reason: v.optional(v.picklist(TRIBE_REPORT_REASONS, 'Invalid reason')),
		explanation: plainText(DECISION_EXPLANATION_MAX_LENGTH),
	}),
	v.check(({ type, reason }) => (type !== 'hide' && type !== 'remove') || !!reason, 'This decision needs a reason'),
	v.check(
		({ type, target }) => target.kind !== 'seed' || type === 'dismiss' || type === 'uphold',
		'A report about the seed is upheld or dismissed',
	),
);

export type FileTribeReportInput = v.InferOutput<typeof fileTribeReportSchema>;
export type DecisionNoticeQuery = v.InferOutput<typeof decisionNoticeQuerySchema>;
export type AppealDecisionInput = v.InferOutput<typeof appealDecisionSchema>;
export type DecideReportInput = v.InferOutput<typeof decideReportSchema>;
