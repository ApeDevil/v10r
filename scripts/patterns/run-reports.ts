/**
 * Where runner reports live, one file per lane (`vitest.json`, `bun.json`), outside the repository
 * (`node_modules/.cache/v10r/evidence/`, or `$V10R_EVIDENCE_REPORT_DIR`). A report is a run's own
 * output, never committed: the ledger is what is kept.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { RunReport } from '../../pattern-library/evidence/run-report.ts';

const ROOT = join(import.meta.dirname, '..', '..');
export const REPORT_DIR =
	process.env.V10R_EVIDENCE_REPORT_DIR ?? join(ROOT, 'node_modules', '.cache', 'v10r', 'evidence');

export const reportPath = (lane: RunReport['lane']) => join(REPORT_DIR, `${lane}.json`);

export function writeReport(report: RunReport): void {
	const path = reportPath(report.lane);
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, `${JSON.stringify(report)}\n`);
}

/** The lane's report, or null when there is none (never an empty stand-in). */
export function readReport(lane: RunReport['lane']): unknown {
	const path = reportPath(lane);
	if (!existsSync(path)) return null;
	try {
		return JSON.parse(readFileSync(path, 'utf8'));
	} catch {
		return { problem: `${path} is not valid JSON` };
	}
}

export function removeReport(lane: RunReport['lane']): void {
	rmSync(reportPath(lane), { force: true });
}
