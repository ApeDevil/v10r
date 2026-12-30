import { TRIBE_REPORT_REASONS, type TribeReportReason } from '#lib/tribe/reporting.ts';

export const TRUSTED_AFTER_DAYS = 7;
export const UPHELD_REPORTS_FOR_DOUBLE_WEIGHT = 3;
export const DISMISSED_REPORTS_TOLERATED = 2;
export const HIDE_THRESHOLD = 3;

export interface ReporterRecord {
	upheld: number;
	dismissed: number;
}

export interface TrustedReport extends ReporterRecord {
	reason: TribeReportReason;
}

export function reportWeight({ upheld, dismissed }: ReporterRecord): 0 | 1 | 2 {
	if (dismissed > upheld + DISMISSED_REPORTS_TOLERATED) return 0;
	return upheld >= UPHELD_REPORTS_FOR_DOUBLE_WEIGHT ? 2 : 1;
}

export function reasonToHide(reports: readonly TrustedReport[]): TribeReportReason | null {
	const weightByReason = new Map<TribeReportReason, number>();
	let total = 0;
	for (const report of reports) {
		const weight = reportWeight(report);
		total += weight;
		weightByReason.set(report.reason, (weightByReason.get(report.reason) ?? 0) + weight);
	}
	if (total < HIDE_THRESHOLD) return null;
	const gravestFirst = TRIBE_REPORT_REASONS.map((reason) => ({ reason, weight: weightByReason.get(reason) ?? 0 }));
	return gravestFirst.reduce((heaviest, next) => (next.weight > heaviest.weight ? next : heaviest)).reason;
}
