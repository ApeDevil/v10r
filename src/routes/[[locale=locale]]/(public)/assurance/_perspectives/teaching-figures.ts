import type {
	AssuranceDoctrine,
	AssuranceEvidenceRow,
	DoctrineStep,
	FormalPart,
	InvariantEvidenceRow,
	RiskExample,
	RiskFactor,
} from '#lib/server/docs/assurance-doctrine.ts';
import type { Registry } from '#lib/server/patterns/index.ts';
import { verificationOf } from '#patterns/schema.ts';

export type VLevel = 'needs' | 'requirements' | 'design' | 'detail';
export type VCheck = 'acceptance' | 'system' | 'integration' | 'unit';
export type PyramidBand = 'few' | 'middle' | 'many';
export type ClaimStatus = 'verified' | 'partial' | 'unassessed' | 'stale' | 'failing' | 'na' | 'unknown';

export const CLAIM_STATUSES: readonly ClaimStatus[] = [
	'verified',
	'partial',
	'unassessed',
	'stale',
	'failing',
	'na',
	'unknown',
];

const V_MODEL: readonly { level: VLevel; check: VCheck; evidence: readonly string[] }[] = [
	{ level: 'needs', check: 'acceptance', evidence: ['Production acceptance', 'AI answer evaluation', 'AI users'] },
	{
		level: 'requirements',
		check: 'system',
		evidence: ['Browser specs', 'Crowd', 'Click paths', 'Pattern evidence ledger', 'Build and performance ratchet'],
	},
	{ level: 'design', check: 'integration', evidence: ['Architecture and naming gates', 'Database constraints'] },
	{ level: 'detail', check: 'unit', evidence: ['Unit and database tests', 'Type check'] },
];

const PYRAMID: readonly { band: PyramidBand; evidence: readonly string[] }[] = [
	{ band: 'few', evidence: ['Production acceptance', 'AI answer evaluation', 'AI users'] },
	{ band: 'middle', evidence: ['Browser specs', 'Crowd', 'Click paths'] },
	{ band: 'many', evidence: ['Unit and database tests'] },
];

const ALWAYS_ON = [
	'Type check',
	'Architecture and naming gates',
	'Database constraints',
	'Build and performance ratchet',
	'Pattern evidence ledger',
] as const;

export type InputMode = 'examples' | 'generated' | 'exhaustive' | 'proof';
export type ProofNode = 'specification' | 'model' | 'proof' | 'linkage' | 'trusted' | 'validation';

const INPUT_MODES: readonly { mode: InputMode; evidence: string }[] = [
	{ mode: 'examples', evidence: 'Three examples' },
	{ mode: 'generated', evidence: 'Generated inputs (property-based testing)' },
	{ mode: 'exhaustive', evidence: 'Every page path the build emits, for every locale' },
	{ mode: 'proof', evidence: 'A proof over a model' },
];

const SUFFICIENT_MODE: InputMode = 'exhaustive';

const PROOF_NODES: readonly { node: ProofNode; step: string; part: string | null }[] = [
	{ node: 'specification', step: 'Write the specification.', part: 'Specification' },
	{ node: 'model', step: 'Build the model.', part: null },
	{ node: 'proof', step: 'Prove it.', part: 'Proof' },
	{ node: 'linkage', step: 'Link it to the code.', part: 'Implementation linkage' },
	{ node: 'trusted', step: 'State the trusted base.', part: 'Trusted assumptions' },
	{ node: 'validation', step: 'Validate it.', part: 'Empirical validation' },
];

export type RungMark = 'floor' | 'added' | null;

const RISK_READINGS: readonly { change: string; raises: readonly string[]; climbs: readonly string[] }[] = [
	{ change: 'A new label colour on one public page', raises: [], climbs: [] },
	{
		change: 'An authorization rule for an admin action',
		raises: ['Consequence', 'Likelihood and exposure', 'Detectability', 'Blast radius'],
		climbs: ['Example tests', 'Gates and constraints'],
	},
	{
		change: 'A migration that rewrites stored rows',
		raises: ['Consequence', 'Reversibility'],
		climbs: ['Example tests', 'Gates and constraints'],
	},
	{
		change: 'A spending limit on a metered service',
		raises: ['Consequence', 'Likelihood and exposure', 'Detectability'],
		climbs: ['Gates and constraints'],
	},
];

const CLAIM_TREE_RECORD = 'software-assurance';
const TRACED_RECORDS = ['software-assurance', 'risk-proportionate-assurance', 'formal-verification'] as const;

export interface PlacedEvidence {
	evidence: string;
	question: AssuranceEvidenceRow['question'];
}

export interface TraceCell {
	record: string;
	status: ClaimStatus;
	inherited: boolean;
	by: string[];
}

export interface NumberedStep extends DoctrineStep {
	number: number;
}

export interface TeachingFigures {
	proportion: {
		changes: RiskExample[];
		factors: { factor: string; raisedBy: boolean[] }[];
		cost: RiskFactor;
		rungs: { rung: string; marks: RungMark[] }[];
	};
	inputSpace: { mode: InputMode; row: InvariantEvidenceRow; sufficient: boolean }[];
	proofMap: {
		choose: NumberedStep;
		nodes: { node: ProofNode; step: NumberedStep; goesWrong: FormalPart['goesWrong'] | null }[];
		report: NumberedStep;
	};
	vModel: { level: VLevel; check: VCheck; relation: 'validates' | 'verifies'; evidence: PlacedEvidence[] }[];
	pyramid: { band: PyramidBand; evidence: PlacedEvidence[] }[];
	alwaysOn: PlacedEvidence[];
	claimTree: {
		claims: { key: string; text: string; status: ClaimStatus; by: string[] }[];
		href: string | null;
		evidence: { ref: string; kind: string; result: string; fresh: boolean }[];
	};
	trace: {
		records: { id: string; title: string }[];
		rows: { claim: string; cells: TraceCell[] }[];
		library: Partial<Record<ClaimStatus, number>> | null;
	};
}

function placer(doctrine: AssuranceDoctrine) {
	const byName = new Map(doctrine.evidence.map((row) => [row.evidence, row]));
	return (names: readonly string[]): PlacedEvidence[] =>
		names.map((name) => {
			const row = byName.get(name);
			if (!row) throw new Error(`/assurance places "${name}", which the doctrine's evidence table no longer lists`);
			return { evidence: row.evidence, question: row.question };
		});
}

function inputSpaceOf(doctrine: AssuranceDoctrine): TeachingFigures['inputSpace'] {
	return INPUT_MODES.map(({ mode, evidence }) => {
		const row = doctrine.invariant.evidence.find((entry) => entry.evidence === evidence);
		if (!row) throw new Error(`/assurance draws "${evidence}", which the invariant example no longer lists`);
		return { mode, row, sufficient: mode === SUFFICIENT_MODE };
	});
}

function proofMapOf(doctrine: AssuranceDoctrine): TeachingFigures['proofMap'] {
	const { steps, parts } = doctrine.formal;
	const step = (lead: string): NumberedStep => {
		const index = steps.findIndex((entry) => entry.lead === lead);
		if (index < 0) throw new Error(`/assurance draws the step "${lead}", which the formal method no longer lists`);
		return { ...steps[index], number: index + 1 };
	};
	const goesWrong = (part: string | null) => {
		if (part === null) return null;
		const row = parts.find((entry) => entry.part === part);
		if (!row) throw new Error(`/assurance draws the part "${part}", which the formal claim no longer lists`);
		return row.goesWrong;
	};
	return {
		choose: { ...steps[0], number: 1 },
		nodes: PROOF_NODES.map((entry) => ({ node: entry.node, step: step(entry.step), goesWrong: goesWrong(entry.part) })),
		report: { ...steps[steps.length - 1], number: steps.length },
	};
}

function proportionOf(doctrine: AssuranceDoctrine): TeachingFigures['proportion'] {
	const { examples, factors, ladder } = doctrine.risk;
	const changes = RISK_READINGS.map((reading) => {
		const row = examples.find((entry) => entry.change === reading.change);
		if (!row) throw new Error(`/assurance reads the change "${reading.change}", which the doctrine no longer lists`);
		return row;
	});
	const named = (names: readonly string[], known: readonly string[], what: string) => {
		for (const name of names)
			if (!known.includes(name))
				throw new Error(`/assurance reads the ${what} "${name}", which the doctrine no longer lists`);
	};
	const cost = factors.find((row) => row.raisesWhen.startsWith('Never'));
	if (!cost)
		throw new Error(
			'/assurance draws the cost of assurance, which the risk factors no longer mark as never raising it',
		);
	for (const reading of RISK_READINGS) {
		named(
			reading.raises,
			factors.map((row) => row.factor),
			'factor',
		);
		named(
			reading.climbs,
			ladder.map((row) => row.rung),
			'rung',
		);
	}
	return {
		changes,
		factors: factors
			.filter((row) => row !== cost)
			.map((row) => ({
				factor: row.factor,
				raisedBy: RISK_READINGS.map((reading) => reading.raises.includes(row.factor)),
			})),
		cost,
		rungs: ladder.map((row) => ({
			rung: row.rung,
			marks: RISK_READINGS.map((reading): RungMark => {
				if (row.earnsWhen.startsWith('Always')) return 'floor';
				return reading.climbs.includes(row.rung) ? 'added' : null;
			}),
		})),
	};
}

const INVARIANT_STATUS: Record<string, ClaimStatus> = {
	verified: 'verified',
	partial: 'partial',
	unverified: 'unassessed',
	failing: 'failing',
};

function statusOf(registry: Registry, record: string, claim: string): TraceCell {
	const verification = verificationOf(registry, record);
	if (!verification) return { record, status: 'unknown', inherited: false, by: [] };
	const derived = verification.invariants.find((entry) => entry.invariant === claim);
	if (!derived) return { record, status: 'na', inherited: false, by: [] };
	const staleBy = verification.evidence.some(
		(decision) =>
			decision.decision === 'stale' &&
			registry.patterns
				.find((entry) => entry.id === record)
				?.evidence.some(
					(declared) =>
						decision.evidence.endsWith(`/${declared.id}`) &&
						declared.covers.some((cover) => claim.endsWith(`#${cover.invariant}`)),
				),
	);
	return {
		record,
		status: derived.status === 'unverified' && staleBy ? 'stale' : (INVARIANT_STATUS[derived.status] ?? 'unknown'),
		inherited: derived.inherited,
		by: derived.by.map((ref) => ref.slice(ref.indexOf('/') + 1)),
	};
}

export function teachingFigures(
	doctrine: AssuranceDoctrine,
	registry: Registry,
	hrefOf: (record: string) => string | null = () => null,
): TeachingFigures {
	const place = placer(doctrine);
	const recordOf = (id: string) => {
		const record = registry.patterns.find((entry) => entry.id === id);
		if (!record) throw new Error(`/assurance traces ${id}, which the registry no longer holds`);
		return record;
	};

	const treeRecord = recordOf(CLAIM_TREE_RECORD);
	const treeVerification = verificationOf(registry, CLAIM_TREE_RECORD);
	const claimId = (key: string) => `${CLAIM_TREE_RECORD}#${key}`;

	const summary = registry.verification?.summary;
	return {
		proportion: proportionOf(doctrine),
		inputSpace: inputSpaceOf(doctrine),
		proofMap: proofMapOf(doctrine),
		vModel: V_MODEL.map((row) => ({
			level: row.level,
			check: row.check,
			relation: row.check === 'acceptance' ? 'validates' : 'verifies',
			evidence: place(row.evidence),
		})),
		pyramid: PYRAMID.map((row) => ({ band: row.band, evidence: place(row.evidence) })),
		alwaysOn: place(ALWAYS_ON),
		claimTree: {
			href: hrefOf(CLAIM_TREE_RECORD),
			claims: treeRecord.invariants.map((invariant) => {
				const cell = statusOf(registry, CLAIM_TREE_RECORD, claimId(invariant.key));
				return { key: invariant.key, text: invariant.text, status: cell.status, by: cell.by };
			}),
			evidence: treeRecord.evidence.map((declared) => {
				const decision = treeVerification?.evidence.find((entry) => entry.evidence.endsWith(`/${declared.id}`));
				return {
					ref: declared.id,
					kind: declared.kind,
					result: decision?.result ?? 'none',
					fresh: decision !== undefined && decision.decision !== 'stale',
				};
			}),
		},
		trace: {
			records: TRACED_RECORDS.map((id) => ({ id, title: recordOf(id).title })),
			rows: TRACED_RECORDS.flatMap((owner) =>
				recordOf(owner).invariants.map((invariant) => {
					const claim = `${owner}#${invariant.key}`;
					return { claim, cells: TRACED_RECORDS.map((record) => statusOf(registry, record, claim)) };
				}),
			),
			library: summary
				? {
						verified: summary.invariants.verified,
						partial: summary.invariants.partial,
						unassessed: summary.invariants.unverified,
						failing: summary.invariants.failing,
					}
				: null,
		},
	};
}
