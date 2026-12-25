import type { Registry } from '../schema.ts';
import { globalInvariantId } from './evidence-model.ts';
import type { VerificationProjection } from './projection.ts';
import { GAP_RISKS, type GapRisk } from './verification-gaps.ts';

/**
 * What keeps a partially verified guarantee from being verified.
 *
 * `citation`: an existing test asserts the rest and the record does not cite it.
 * `combination`: the cited checks assert every clause between them, and no one has reviewed them as one group.
 * `assertion`: a clause no cited check asserts, and a test could.
 * `breadth`: every clause is asserted on examples, while the claim says every or never.
 * `environment`: the rest shows only on real infrastructure or hardware: two database connections, a CDN, a phone.
 * `review`: the rest is a judgment, or a duty the claim leaves to its callers.
 */
export const MISSING_PROOFS = ['citation', 'combination', 'assertion', 'breadth', 'environment', 'review'] as const;
export type MissingProof = (typeof MISSING_PROOFS)[number];

export interface PartialAssessment {
	risk: GapRisk;
	missing: MissingProof;
	needed?: string;
	test?: string;
}

export interface PartialGuarantee {
	invariant: string;
	risk: GapRisk | 'unassessed';
	missing: MissingProof | 'unassessed';
	needed?: string;
	test?: string;
	/** Cited checks without a current passing result. */
	notCurrent: string[];
}

export interface PartialInventory {
	partial: number;
	guarantees: PartialGuarantee[];
	/** Assessed claims that are no longer partial, or no longer declared. */
	settled: string[];
}

const RISKS = ['unassessed', ...GAP_RISKS] as const;
const PROOFS = [...MISSING_PROOFS, 'unassessed'] as const;

export function partialGuarantees(
	registry: Registry,
	projection: VerificationProjection,
	assessments: Readonly<Record<string, PartialAssessment>>,
): PartialInventory {
	const guarantees = registry.patterns.flatMap((record) => {
		const verification = projection.records[record.id];
		return (verification?.invariants ?? [])
			.filter((derived) => !derived.inherited && derived.status === 'partial')
			.map(({ invariant }): PartialGuarantee => {
				const notCurrent = record.evidence
					.filter((entry) => entry.covers.some((c) => globalInvariantId(record.id, c.invariant) === invariant))
					.map((entry) => `${record.id}/${entry.id}`)
					.filter((id) =>
						verification.evidence.some(
							({ evidence, decision }) => evidence === id && (decision === 'stale' || decision === 'not-run'),
						),
					);
				return { invariant, ...(assessments[invariant] ?? { risk: 'unassessed', missing: 'unassessed' }), notCurrent };
			});
	});
	guarantees.sort(
		(a, b) =>
			RISKS.indexOf(a.risk) - RISKS.indexOf(b.risk) ||
			PROOFS.indexOf(a.missing) - PROOFS.indexOf(b.missing) ||
			(a.invariant < b.invariant ? -1 : 1),
	);
	const open = new Set(guarantees.map(({ invariant }) => invariant));
	return {
		partial: projection.summary.invariants.partial,
		guarantees,
		settled: Object.keys(assessments).filter((invariant) => !open.has(invariant)),
	};
}

const cell = (text: string) => text.replaceAll('|', '\\|').replaceAll('\n', ' ');

export function partialReport({ partial, guarantees, settled }: PartialInventory): string {
	const count = (match: (guarantee: PartialGuarantee) => boolean) => guarantees.filter(match).length;
	const risks = RISKS.filter((risk) => risk !== 'unassessed' || count((g) => g.risk === risk) > 0);
	const row = (label: string, inRow: (guarantee: PartialGuarantee) => boolean) =>
		`| ${[label, ...MISSING_PROOFS.map((proof) => count((g) => inRow(g) && g.missing === proof)), count(inRow)].join(' | ')} |`;
	return [
		'# Partially verified guarantees',
		'',
		`${partial} guarantees are partially verified; ${count((g) => g.notCurrent.length > 0)} of them also cite a check without a current result.`,
		'What each cited check leaves out is the `partial` text of its coverage in `registry.json`.',
		'',
		`| Risk | ${MISSING_PROOFS.join(' | ')} | All |`,
		`|---|${MISSING_PROOFS.map(() => '---').join('|')}|---|`,
		...risks.map((risk) => row(risk, (g) => g.risk === risk)),
		row('all', () => true),
		'',
		'| Guarantee | Risk | Missing proof | Evidence needed | Checks to run |',
		'|---|---|---|---|---|',
		...guarantees.map(
			({ invariant, risk, missing, needed = '', test, notCurrent }) =>
				`| \`${invariant}\` | ${risk} | ${missing} | ${cell(needed)}${test ? ` \`${test}\`` : ''} | ${notCurrent.map((id) => `\`${id}\``).join(', ')} |`,
		),
		'',
		...(settled.length > 0 ? [`Assessed, no longer partial: ${settled.map((id) => `\`${id}\``).join(', ')}.`, ''] : []),
	].join('\n');
}
