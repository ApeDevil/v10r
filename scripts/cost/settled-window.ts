/**
 * Settled billing windows: which billing days may compare two deployed revisions, offline.
 *
 *   node --experimental-strip-types scripts/cost/settled-window.ts <evidence.json> [--compare <a> <b>] [--now <iso>]
 *
 * A billing day runs 08:00 → 08:00 UTC. It is settled when it was read at least `SETTLE_HOURS`
 * after it closed, counts whole invocations and carries a storage line; earlier reads are prorated
 * partials (#313, #319). It measures one revision only when no other revision was live inside it.
 * Two revisions compare only on settled days of their own. Otherwise the gap is named with the
 * earliest read that can close it, so nobody polls. The evidence file stays private: it holds the
 * production timeline and how each saved billing day was read, never amounts.
 */
import { readFileSync } from 'node:fs';

export const DAY_CLOSE_HOUR_UTC = 8;
export const SETTLE_HOURS = 23;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export interface LiveRevision {
	revision: string;
	liveFrom: string;
}

export interface BillingRead {
	day: string;
	readAt: string;
	wholeInvocations: boolean;
	storageLine: boolean;
}

export interface SettledEvidence {
	deployments: LiveRevision[];
	windows: BillingRead[];
}

export type WindowState = 'settled' | 'partial' | 'mixed';

export interface WindowVerdict {
	day: string;
	state: WindowState;
	revisions: string[];
	reason: string;
}

export interface RevisionGap {
	revision: string;
	reason: string;
	earliestRead: string | null;
}

export interface Comparison {
	comparable: boolean;
	settled: Record<string, string[]>;
	gaps: RevisionGap[];
}

const windowStart = (day: string) => Date.parse(`${day}T${String(DAY_CLOSE_HOUR_UTC).padStart(2, '0')}:00:00Z`);

function byTime(deployments: readonly LiveRevision[]): LiveRevision[] {
	return [...deployments].sort((a, b) => Date.parse(a.liveFrom) - Date.parse(b.liveFrom));
}

export function revisionsLive(start: number, end: number, deployments: readonly LiveRevision[]): string[] {
	const ordered = byTime(deployments);
	const atStart = ordered.filter((deployment) => Date.parse(deployment.liveFrom) <= start).at(-1);
	const during = ordered.filter((deployment) => {
		const from = Date.parse(deployment.liveFrom);
		return from > start && from < end;
	});
	return [...(atStart ? [atStart.revision] : []), ...during.map((deployment) => deployment.revision)];
}

export function classifyWindow(read: BillingRead, deployments: readonly LiveRevision[]): WindowVerdict {
	const start = windowStart(read.day);
	const end = start + DAY;
	const revisions = revisionsLive(start, end, deployments);
	const settleAt = end + SETTLE_HOURS * HOUR;
	if (Date.parse(read.readAt) < settleAt)
		return {
			day: read.day,
			state: 'partial',
			revisions,
			reason: `read before ${new Date(settleAt).toISOString()}: a prorated partial`,
		};
	if (!read.wholeInvocations || !read.storageLine)
		return {
			day: read.day,
			state: 'partial',
			revisions,
			reason: read.wholeInvocations ? 'no storage line' : 'fractional invocations',
		};
	const knownAtStart = deployments.some((deployment) => Date.parse(deployment.liveFrom) <= start);
	if (!knownAtStart || revisions.length !== 1)
		return {
			day: read.day,
			state: 'mixed',
			revisions,
			reason: knownAtStart ? `${revisions.length} revisions live` : 'no revision known live when it opened',
		};
	return { day: read.day, state: 'settled', revisions, reason: 'whole day on one revision' };
}

export function firstWholeWindow(revision: string, deployments: readonly LiveRevision[]): number | null {
	const ordered = byTime(deployments);
	const index = ordered.findIndex((deployment) => deployment.revision === revision);
	if (index === -1) return null;
	const liveFrom = Date.parse(ordered[index].liveFrom);
	const sameDayClose = Date.UTC(
		new Date(liveFrom).getUTCFullYear(),
		new Date(liveFrom).getUTCMonth(),
		new Date(liveFrom).getUTCDate(),
		DAY_CLOSE_HOUR_UTC,
	);
	const start = sameDayClose >= liveFrom ? sameDayClose : sameDayClose + DAY;
	const next = ordered[index + 1];
	if (next && Date.parse(next.liveFrom) < start + DAY) return null;
	return start;
}

export function compareRevisions(first: string, second: string, evidence: SettledEvidence, now: string): Comparison {
	const verdicts = evidence.windows.map((read) => classifyWindow(read, evidence.deployments));
	const settled: Record<string, string[]> = {};
	const gaps: RevisionGap[] = [];
	for (const revision of [first, second]) {
		settled[revision] = verdicts
			.filter((verdict) => verdict.state === 'settled' && verdict.revisions[0] === revision)
			.map((verdict) => verdict.day);
		if (settled[revision].length > 0) continue;
		const start = firstWholeWindow(revision, evidence.deployments);
		if (start === null) {
			gaps.push({
				revision,
				reason: 'never live for a whole billing day: a later release replaced it within its first day',
				earliestRead: null,
			});
			continue;
		}
		const earliest = Math.max(start + DAY + SETTLE_HOURS * HOUR, Date.parse(now));
		const day = new Date(start).toISOString().slice(0, 10);
		gaps.push({
			revision,
			reason: `no settled whole day saved; its first whole day is ${day} 08:00 → 08:00 UTC, if no release lands in it`,
			earliestRead: new Date(earliest).toISOString(),
		});
	}
	return { comparable: gaps.length === 0, settled, gaps };
}

export function formatSettledWindows(evidence: SettledEvidence, comparison?: Comparison): string {
	const lines = ['billing day   state     revisions            reason'];
	for (const read of evidence.windows) {
		const verdict = classifyWindow(read, evidence.deployments);
		lines.push(
			`${verdict.day}    ${verdict.state.padEnd(9)} ${verdict.revisions.join(' → ').padEnd(20)} ${verdict.reason}`,
		);
	}
	if (comparison) {
		lines.push('');
		if (comparison.comparable)
			lines.push(
				`comparable: ${Object.entries(comparison.settled)
					.map(([revision, days]) => `${revision} on ${days.join(', ')}`)
					.join(' against ')}`,
			);
		else
			for (const gap of comparison.gaps)
				lines.push(
					`not comparable: ${gap.revision}: ${gap.reason}` +
						(gap.earliestRead ? `; earliest valid read ${gap.earliestRead}` : ''),
				);
	}
	return lines.join('\n');
}

if (process.argv[1]?.endsWith('settled-window.ts')) {
	const [file] = process.argv.slice(2).filter((argument) => !argument.startsWith('--'));
	if (!file) {
		console.error('settled-window: give the evidence file (deployments and billing reads)');
		process.exit(2);
	}
	const evidence = JSON.parse(readFileSync(file, 'utf8')) as SettledEvidence;
	const at = process.argv.indexOf('--compare');
	const nowAt = process.argv.indexOf('--now');
	const now = nowAt === -1 ? new Date().toISOString() : process.argv[nowAt + 1];
	const comparison =
		at === -1 ? undefined : compareRevisions(process.argv[at + 1], process.argv[at + 2], evidence, now);
	console.log(formatSettledWindows(evidence, comparison));
	process.exit(comparison && !comparison.comparable ? 1 : 0);
}
