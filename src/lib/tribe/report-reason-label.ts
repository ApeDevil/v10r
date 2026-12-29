import * as m from '#lib/paraglide/messages.js';
import type { TribeReportReason } from './reporting.ts';

const REASON_LABELS: Record<TribeReportReason, () => string> = {
	child_safety: m.tribe_reporting_reason_child_safety,
	illegal: m.tribe_reporting_reason_illegal,
	harassment: m.tribe_reporting_reason_harassment,
	sexual: m.tribe_reporting_reason_sexual,
	privacy: m.tribe_reporting_reason_privacy,
	spam: m.tribe_reporting_reason_spam,
	other: m.tribe_reporting_reason_other,
};

export const reportReasonLabel = (reason: TribeReportReason): string => REASON_LABELS[reason]();
