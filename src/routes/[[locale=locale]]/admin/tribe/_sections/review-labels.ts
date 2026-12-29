import * as m from '#lib/paraglide/messages.js';
import type { TribePostStatus } from '#lib/tribe/discussion.ts';
import type { ADMIN_CONTENT_DECISIONS, TribeDecisionType, TribeReportTarget } from '#lib/tribe/reporting.ts';

export type ContentDecisionType = (typeof ADMIN_CONTENT_DECISIONS)[number];

interface ReviewedContent {
	status: TribePostStatus;
	isDeleted: boolean;
}

const KIND_LABELS: Record<TribeReportTarget['kind'], () => string> = {
	seed: m.admin_tribe_kind_seed,
	post: m.admin_tribe_kind_post,
	critique: m.admin_tribe_kind_critique,
};

const STATUS_LABELS: Record<TribePostStatus, () => string> = {
	visible: m.admin_tribe_status_visible,
	hidden: m.admin_tribe_status_hidden,
	removed: m.admin_tribe_status_removed,
};

const DECISION_LABELS: Partial<Record<TribeDecisionType, () => string>> = {
	hide: m.admin_tribe_type_hide,
	restore: m.admin_tribe_type_restore,
	uphold: m.admin_tribe_type_uphold,
	remove: m.admin_tribe_type_remove,
	dismiss: m.admin_tribe_type_dismiss,
};

export const targetKindLabel = (target: TribeReportTarget) => KIND_LABELS[target.kind]();
export const decisionTypeLabel = (type: TribeDecisionType) => DECISION_LABELS[type]?.() ?? type;
export const contentStatusLabel = ({ status, isDeleted }: ReviewedContent) =>
	isDeleted ? m.admin_tribe_status_deleted() : STATUS_LABELS[status]();

export function decisionsFor(content: ReviewedContent | null): readonly ContentDecisionType[] {
	if (!content || content.isDeleted) return ['uphold', 'dismiss'];
	if (content.status === 'visible') return ['dismiss', 'hide', 'remove'];
	return content.status === 'hidden' ? ['restore', 'uphold', 'remove'] : ['restore', 'uphold'];
}
