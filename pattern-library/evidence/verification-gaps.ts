import type { PatternRecord, Registry } from '../schema.ts';
import type { EvidenceDecisionState, InvariantStatus } from './derive-maturity.ts';
import { INVARIANT_STATUSES } from './derive-maturity.ts';
import { globalInvariantId, laneOf, MACHINE_EVIDENCE_KINDS, type VerificationLane } from './evidence-model.ts';
import type { VerificationProjection } from './projection.ts';

/**
 * `high`: a secret, a permission, a person's privacy or stored work is exposed or lost if the claim is false.
 * `medium`: a reader or an adopter meets wrong behaviour or a misleading statement.
 * `low`: a convention or a judgment slips, and a person still stands between it and any harm.
 */
export const GAP_RISKS = ['high', 'medium', 'low'] as const;
export type GapRisk = (typeof GAP_RISKS)[number];

/**
 * `run`: a declared check covers the claim but has no current passing result.
 * `citation`: a test asserts part of the claim and the record does not cite it.
 * `assertion`: no test asserts the claim, and one could.
 * `review`: the claim is a judgment; only a recorded review can show it.
 */
export const GAP_CAUSES = ['run', 'citation', 'assertion', 'review'] as const;
export type GapCause = (typeof GAP_CAUSES)[number];

export interface GapAssessment {
	risk: GapRisk;
	missing?: Exclude<GapCause, 'run'>;
	needed?: string;
	test?: string;
	/** Where the code does not do what the claim says: settle this before writing the evidence. */
	conflict?: string;
}

export interface MissingRun {
	evidence: string;
	lane: VerificationLane;
	state: EvidenceDecisionState;
	coversWhole: boolean;
}

export interface VerificationGap {
	invariant: string;
	record: string;
	kind: PatternRecord['kind'];
	text: string;
	risk: GapRisk | 'unassessed';
	cause: GapCause;
	runs: MissingRun[];
	needed: string;
	conflict?: string;
}

export interface InheritedGap {
	invariant: string;
	record: string;
	atOrigin: InvariantStatus;
}

export interface GapInventory {
	totals: Record<InvariantStatus, number>;
	declared: number;
	inherited: InheritedGap[];
	gaps: VerificationGap[];
	/** Assessed claims that are no longer unverified, or no longer declared. */
	settled: string[];
}

const riskRank = (risk: VerificationGap['risk']) => (risk === 'unassessed' ? -1 : GAP_RISKS.indexOf(risk));

export function verificationGaps(
	registry: Registry,
	projection: VerificationProjection,
	assessments: Readonly<Record<string, GapAssessment>>,
): GapInventory {
	const totals = Object.fromEntries(INVARIANT_STATUSES.map((status) => [status, 0])) as Record<InvariantStatus, number>;
	const statusAtOrigin = new Map(
		Object.values(projection.records).flatMap(({ invariants }) =>
			invariants.filter((own) => !own.inherited).map((own) => [own.invariant, own.status] as const),
		),
	);
	const inherited: InheritedGap[] = [];
	const gaps: VerificationGap[] = [];
	let declared = 0;

	for (const record of registry.patterns) {
		const verification = projection.records[record.id];
		declared += record.invariants.length;
		for (const derived of verification?.invariants ?? []) {
			if (derived.inherited) {
				if (derived.status !== 'unverified') continue;
				const { invariant } = derived;
				inherited.push({ invariant, record: record.id, atOrigin: statusAtOrigin.get(invariant) ?? 'unverified' });
				continue;
			}
			totals[derived.status]++;
			if (derived.status !== 'unverified') continue;

			const assessment = assessments[derived.invariant];
			const runs = record.evidence.flatMap((entry): MissingRun[] => {
				const coverage = entry.covers.find(
					(covered) => globalInvariantId(record.id, covered.invariant) === derived.invariant,
				);
				if (!coverage || !MACHINE_EVIDENCE_KINDS.includes(entry.kind)) return [];
				const evidence = `${record.id}/${entry.id}`;
				const state = verification.evidence.find((decision) => decision.evidence === evidence)?.decision ?? 'not-run';
				return [{ evidence, lane: laneOf(entry), state, coversWhole: coverage.partial === undefined }];
			});
			gaps.push({
				invariant: derived.invariant,
				record: record.id,
				kind: record.kind,
				text: record.invariants.find((own) => globalInvariantId(record.id, own.key) === derived.invariant)?.text ?? '',
				risk: assessment?.risk ?? 'unassessed',
				cause: runs.length > 0 ? 'run' : (assessment?.missing ?? 'assertion'),
				runs,
				needed: runs.length > 0 ? neededRuns(runs) : (assessment?.needed ?? 'Not assessed yet.'),
				...(assessment?.conflict ? { conflict: assessment.conflict } : {}),
			});
		}
	}

	gaps.sort((a, b) => riskRank(a.risk) - riskRank(b.risk) || (a.invariant < b.invariant ? -1 : 1));
	const open = new Set(gaps.map((gap) => gap.invariant));
	return {
		totals,
		declared,
		inherited,
		gaps,
		settled: Object.keys(assessments).filter((invariant) => !open.has(invariant)),
	};
}

function neededRuns(runs: MissingRun[]): string {
	const checks = runs.map(({ evidence, lane, state }) => `\`${evidence}\` (${lane}, ${state})`).join(', ');
	const outcome = runs.some((run) => run.coversWhole) ? 'verified' : 'partially verified';
	return `Run ${checks}. A pass makes it ${outcome}.`;
}

const cell = (text: string) => text.replaceAll('|', '\\|').replaceAll('\n', ' ');

export function gapReport({ totals, declared, inherited, gaps, settled }: GapInventory): string {
	const count = (risk: VerificationGap['risk'], cause: GapCause) =>
		gaps.filter((gap) => gap.risk === risk && gap.cause === cause).length;
	const risks = [...(gaps.some((gap) => gap.risk === 'unassessed') ? (['unassessed'] as const) : []), ...GAP_RISKS];
	return [
		'# Unverified guarantees',
		'',
		`${declared} declared = ${INVARIANT_STATUSES.map((status) => `${totals[status]} ${status}`).join(' + ')}.`,
		`Specializations also inherit ${inherited.length} guarantees they show no evidence for; those are listed last and counted only at their origin.`,
		'',
		`| Risk | ${GAP_CAUSES.map((cause) => `Missing ${cause}`).join(' | ')} | All |`,
		`|---|${GAP_CAUSES.map(() => '---').join('|')}|---|`,
		...risks.map(
			(risk) =>
				`| ${risk} | ${GAP_CAUSES.map((cause) => count(risk, cause)).join(' | ')} | ${gaps.filter((gap) => gap.risk === risk).length} |`,
		),
		`| all | ${GAP_CAUSES.map((cause) => gaps.filter((gap) => gap.cause === cause).length).join(' | ')} | ${gaps.length} |`,
		'',
		`${gaps.filter((gap) => gap.conflict).length} of them conflict with the code as written; each says where.`,
		'',
		'| Guarantee | Risk | Missing | Evidence needed |',
		'|---|---|---|---|',
		...gaps.map(
			(gap) =>
				`| \`${gap.invariant}\` | ${gap.risk} | ${gap.cause} | ${cell(gap.needed)}${gap.conflict ? ` **Conflict:** ${cell(gap.conflict)}` : ''} |`,
		),
		'',
		'| Inherited guarantee | Without evidence in | Status at its origin |',
		'|---|---|---|',
		...inherited.map(({ invariant, record, atOrigin }) => `| \`${invariant}\` | \`${record}\` | ${atOrigin} |`),
		'',
		...(settled.length > 0 ? [`Assessed, no longer open: ${settled.map((id) => `\`${id}\``).join(', ')}.`, ''] : []),
	].join('\n');
}
