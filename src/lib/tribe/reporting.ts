export const TRIBE_REPORT_REASONS = [
	'child_safety',
	'illegal',
	'harassment',
	'sexual',
	'privacy',
	'spam',
	'other',
] as const;

export type TribeReportReason = (typeof TRIBE_REPORT_REASONS)[number];

export const TRIBE_REPORT_STATUSES = ['open', 'upheld', 'dismissed'] as const;

export type TribeReportStatus = (typeof TRIBE_REPORT_STATUSES)[number];

export const TRIBE_DECISION_TYPES = [
	'hide',
	'restore',
	'uphold',
	'remove',
	'dismiss',
	'age_raise',
	'age_undo',
] as const;

export type TribeDecisionType = (typeof TRIBE_DECISION_TYPES)[number];

export const ADMIN_CONTENT_DECISIONS = [
	'hide',
	'restore',
	'uphold',
	'remove',
	'dismiss',
] as const satisfies readonly TribeDecisionType[];

export const REPORT_NOTE_MAX_LENGTH = 1000;
export const DECISION_EXPLANATION_MAX_LENGTH = 1000;
export const APPEAL_MAX_LENGTH = 2000;

export type TribeContentTarget = { kind: 'post'; postId: string } | { kind: 'critique'; ratingId: string };

export type TribeReportTarget = { kind: 'seed' } | TribeContentTarget;

export interface AuthorDecisionNotice {
	decisionId: string;
	type: TribeDecisionType;
	reason: TribeReportReason | null;
	explanation: string | null;
	isAutomatic: boolean;
	decidedAt: string;
	appeal: 'available' | 'open' | 'settled' | 'unavailable';
}
