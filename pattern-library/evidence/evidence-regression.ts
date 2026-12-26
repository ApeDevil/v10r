import { registryDigest } from '../registry-digest.ts';
import type { Registry } from '../schema.ts';
import type { EvidenceDecision, InvariantDerivation, InvariantStatus } from './derive-maturity.ts';
import { globalInvariantId, type LedgerObservation, type RegEvidence } from './evidence-model.ts';
import type { VerificationProjection } from './projection.ts';
import type { GapRisk } from './verification-gaps.ts';

/** Everything one revision says about its evidence. */
export interface EvidenceRevision {
	name: string;
	registry: Registry;
	projection: VerificationProjection;
	observations: readonly LedgerObservation[];
	risks: Readonly<Record<string, GapRisk>>;
	reconciled: readonly { previousId: string; target: string; reason: string }[];
	corrections: readonly { record: string; before: string; reason: string }[];
}

/**
 * `claim-removed`: a guarantee or a stated claim is no longer declared.
 * `evidence-lost`: a check that supported it is gone, covers less, or no longer passes.
 * `evidence-stale`: a check that supported it is about older files.
 */
export const LOSS_KINDS = ['claim-removed', 'evidence-lost', 'evidence-stale'] as const;
export type LossKind = (typeof LOSS_KINDS)[number];

export interface EvidenceLoss {
	kind: LossKind;
	/** The guarantee by global id, or the evidence whose stated claim it is. */
	subject: string;
	/** The record that lost it: another one than the origin for an inherited guarantee. */
	record: string;
	/** `ungraded` counts as critical: nobody has said that losing it is harmless. */
	risk: GapRisk | 'ungraded';
	critical: boolean;
	was: InvariantStatus | 'stated';
	now: InvariantStatus | 'stated' | 'gone';
	detail: string;
}

/**
 * Changes a person reads and no exit status reports: each is legitimate as often as not, or says
 * something about the machine and nothing about the code.
 */
export const EVIDENCE_NOTES = [
	'explained-removal',
	'wording',
	'coverage-text',
	'replaced-check',
	'still-verified',
	'lowered-risk',
	'new-without-evidence',
	'fewer-tests',
	'environment',
] as const;
export type EvidenceNoteKind = (typeof EVIDENCE_NOTES)[number];

export interface EvidenceNote {
	kind: EvidenceNoteKind;
	subject: string;
	detail: string;
}

export interface EvidenceRegression {
	base: string;
	head: string;
	compared: { guarantees: number; critical: number; claims: number };
	losses: EvidenceLoss[];
	notes: EvidenceNote[];
}

const STRENGTH: Record<InvariantStatus, number> = { verified: 2, partial: 1, unverified: 0, failing: -1 };
const RISK_ORDER = ['low', 'medium', 'high'] as const;

/** Why a revision cannot be compared, or nothing. */
export function incomparable({ name, registry, projection }: EvidenceRevision): string[] {
	if (projection.registry !== registryDigest(registry)) return [`${name}: its projection is of another registry`];
	return registry.patterns
		.filter((record) => {
			const derived = projection.records[record.id];
			return (
				!derived ||
				record.invariants.some(
					({ key }) => !derived.invariants.some(({ invariant }) => invariant === `${record.id}#${key}`),
				) ||
				record.evidence.some(({ id }) => !derived.evidence.some(({ evidence }) => evidence === `${record.id}/${id}`))
			);
		})
		.map((record) => `${name}: the projection does not cover all of ${record.id}`);
}

function indexOf(revision: EvidenceRevision) {
	const guarantees = new Map<string, InvariantDerivation & { record: string }>();
	const decisions = new Map<string, EvidenceDecision>();
	const declarations = new Map<string, RegEvidence>();
	const texts = new Map<string, string>();
	for (const record of revision.registry.patterns) {
		const derived = revision.projection.records[record.id];
		for (const invariant of derived.invariants)
			guarantees.set(`${record.id} ${invariant.invariant}`, { ...invariant, record: record.id });
		for (const decision of derived.evidence) decisions.set(decision.evidence, decision);
		for (const entry of record.evidence) declarations.set(`${record.id}/${entry.id}`, entry);
		for (const { key, text } of record.invariants) texts.set(`${record.id}#${key}`, text);
	}
	const observations = new Map(revision.observations.map((entry) => [`${entry.evidence} ${entry.lane}`, entry]));
	return { guarantees, decisions, declarations, texts, observations };
}
type RevisionIndex = ReturnType<typeof indexOf>;

/** 2: supports the whole guarantee. 1: part of it. 0: nothing. */
function supportOf(decision: EvidenceDecision | undefined, invariant: string): number {
	if (decision?.verifies.includes(invariant)) return 2;
	return decision?.partial.includes(invariant) ? 1 : 0;
}

const coverageOf = (entry: RegEvidence | undefined, record: string, invariant: string) =>
	entry?.covers.find((covered) => globalInvariantId(record, covered.invariant) === invariant);

const sameCheck = (a: RegEvidence, b: RegEvidence) =>
	a.kind === b.kind && a.path === b.path && JSON.stringify(a.tests ?? []) === JSON.stringify(b.tests ?? []);

const environmentOf = ({ observed }: LedgerObservation) =>
	`${observed.runner}, ${observed.runtime}, ${observed.platform}`;

type Explanation = { kind: LossKind | 'environment' | 'replaced-check'; text: string } | undefined;

function lostSupport(
	evidence: string,
	{ record, invariant }: InvariantDerivation & { record: string },
	older: RevisionIndex,
	newer: RevisionIndex,
	at: { evidence: string; record: string; invariant: string },
): Explanation {
	const before = supportOf(older.decisions.get(evidence), invariant);
	const decision = newer.decisions.get(at.evidence);
	const after = supportOf(decision, at.invariant);
	if (after >= before) return undefined;
	const named = `\`${evidence}\``;
	const declaredThen = older.declarations.get(evidence);
	const declaredNow = newer.declarations.get(at.evidence);
	if (!declaredNow || !decision) {
		const others = [...newer.declarations].filter(
			([id, entry]) =>
				id.startsWith(`${at.record}/`) &&
				supportOf(newer.decisions.get(id), at.invariant) >= before &&
				!older.declarations.has(id) &&
				entry,
		);
		if (others.some(([, entry]) => declaredThen && sameCheck(declaredThen, entry))) return undefined;
		if (others[0]) return { kind: 'replaced-check', text: `${named} was replaced by \`${others[0][0]}\`` };
		return { kind: 'evidence-lost', text: `${named} is no longer declared` };
	}
	const coveredNow = coverageOf(declaredNow, at.record, at.invariant);
	if (!coveredNow) return { kind: 'evidence-lost', text: `${named} no longer covers it` };
	if (after === 0) {
		if (decision.decision === 'stale') return { kind: 'evidence-stale', text: `${named} is stale` };
		if (decision.decision === 'unavailable')
			return { kind: 'environment', text: `${named} could not run where the ledger was written` };
		return { kind: 'evidence-lost', text: `${named} is ${decision.decision}` };
	}
	if (coveredNow.partial && !coverageOf(declaredThen, record, invariant)?.partial)
		return { kind: 'evidence-lost', text: `${named} now covers only part of it: ${coveredNow.partial}` };
	if (decision.unobserved.length > 0)
		return { kind: 'environment', text: `${named} was not observed in ${decision.unobserved.join(', ')}` };
	return { kind: 'evidence-lost', text: `${named} no longer completes a reviewed group of checks` };
}

type Findings = Pick<EvidenceRegression, 'losses' | 'notes'>;

/** Both revisions, and where the newer one keeps what the older one names. */
function pairOf(base: EvidenceRevision, head: EvidenceRevision) {
	const knownMoves = new Set(base.reconciled.map(({ previousId }) => previousId));
	const moves = new Map(
		head.reconciled.filter(({ previousId }) => !knownMoves.has(previousId)).map((move) => [move.previousId, move]),
	);
	const knownCorrections = new Set(base.corrections.map(({ record, before }) => `${record} ${before}`));
	const corrections = new Map(
		head.corrections
			.map((correction) => [`${correction.record} ${correction.before}`, correction] as const)
			.filter(([id]) => !knownCorrections.has(id)),
	);
	const recordNow = (record: string) => moves.get(record)?.target ?? record;
	const invariantNow = (invariant: string) => {
		const [record, key] = invariant.split('#');
		return `${recordNow(record)}#${key}`;
	};
	const evidenceNow = (evidence: string) => {
		const [record, id] = evidence.split('/');
		return `${recordNow(record)}/${id}`;
	};
	return {
		...{ base, head, older: indexOf(base), newer: indexOf(head) },
		...{ moves, corrections, recordNow, invariantNow, evidenceNow },
	};
}
type RevisionPair = ReturnType<typeof pairOf>;

function comparedGuarantees(pair: RevisionPair): Findings & { critical: number } {
	const { base, head, older, newer, moves, corrections, recordNow, invariantNow, evidenceNow } = pair;
	const losses: EvidenceLoss[] = [];
	const notes: EvidenceNote[] = [];
	/** The base decides: a change that loses evidence cannot excuse itself by lowering the risk. */
	const riskOf = (invariant: string): EvidenceLoss['risk'] =>
		head.risks[invariantNow(invariant)] === 'high' ? 'high' : (base.risks[invariant] ?? 'ungraded');
	const isCritical = (risk: EvidenceLoss['risk']) => risk === 'high' || risk === 'ungraded';

	let critical = 0;
	for (const guarantee of older.guarantees.values()) {
		const { invariant, record, status, inherited } = guarantee;
		const risk = riskOf(invariant);
		if (isCritical(risk)) critical++;
		const subject = invariant;
		const text = older.texts.get(invariant) ?? '';
		const at = { record: recordNow(record), invariant: invariantNow(invariant) };
		const today = newer.guarantees.get(`${at.record} ${at.invariant}`);
		if (!today) {
			const explained = moves.get(record) ?? corrections.get(`${record} ${text}`);
			const [, key] = invariant.split('#');
			const added = [...newer.texts.keys()].filter((id) => !older.texts.has(id));
			const moved = inherited ? undefined : added.find((id) => newer.texts.get(id) === text);
			const movedStatus = moved && newer.guarantees.get(`${moved.split('#')[0]} ${moved}`)?.status;
			const namesake = added.find((id) => id.endsWith(`#${key}`));
			if (explained) notes.push({ kind: 'explained-removal', subject, detail: explained.reason });
			else if (moved && movedStatus && STRENGTH[movedStatus] >= STRENGTH[status])
				notes.push({ kind: 'explained-removal', subject, detail: `Moved word for word to \`${moved}\`.` });
			else
				losses.push({
					...{ kind: 'claim-removed', subject, record, risk, critical: isCritical(risk), was: status, now: 'gone' },
					detail: inherited
						? 'The record no longer inherits it.'
						: `Was: ${text}${namesake ? ` The same key is new in \`${namesake}\`.` : ''}`,
				});
			continue;
		}
		const textNow = newer.texts.get(at.invariant) ?? '';
		if (!inherited && textNow !== text) notes.push({ kind: 'wording', subject, detail: `Was: ${text} Is: ${textNow}` });
		const riskBefore = base.risks[invariant];
		const riskAfter = head.risks[at.invariant];
		if (!inherited && riskBefore && riskAfter && RISK_ORDER.indexOf(riskAfter) < RISK_ORDER.indexOf(riskBefore))
			notes.push({ kind: 'lowered-risk', subject, detail: `${riskBefore}, now ${riskAfter}` });

		const explanations = [...older.decisions.keys()]
			.filter((id) => id.startsWith(`${record}/`))
			.flatMap((id) => {
				const coverage = coverageOf(newer.declarations.get(evidenceNow(id)), at.record, at.invariant)?.partial;
				const coverageBefore = coverageOf(older.declarations.get(id), record, invariant)?.partial;
				if (coverage && coverageBefore && coverage !== coverageBefore)
					notes.push({
						kind: 'coverage-text',
						subject,
						detail: `\`${id}\` was: ${coverageBefore} Is: ${coverage}`,
					});
				return lostSupport(id, guarantee, older, newer, { evidence: evidenceNow(id), ...at }) ?? [];
			});
		for (const { kind, text: detail } of explanations)
			if (kind === 'environment' || kind === 'replaced-check') notes.push({ kind, subject, detail });
			else if (today.status === 'verified') notes.push({ kind: 'still-verified', subject, detail });
		if (today.status === 'verified') continue;
		const dropped = STRENGTH[today.status] < STRENGTH[status];
		const isFailing = today.status === 'failing';
		const hasLoss = explanations.some(({ kind }) => (LOSS_KINDS as readonly string[]).includes(kind));
		if (dropped && !hasLoss && (isFailing || explanations.length === 0))
			explanations.push({
				kind: 'evidence-lost',
				text: isFailing ? `failing: ${today.by.join(', ')}` : 'its status fell',
			});
		for (const kind of LOSS_KINDS) {
			const reasons = explanations.filter((entry) => entry.kind === kind);
			if (reasons.length === 0) continue;
			losses.push({
				...{ kind, subject, record, risk, critical: isCritical(risk), was: status, now: today.status },
				detail: reasons.map((entry) => entry.text).join('; '),
			});
		}
	}

	for (const [id, { invariant, inherited, status }] of newer.guarantees) {
		const isNew = !older.guarantees.has(id) && ![...moves.values()].some(({ target }) => id.startsWith(`${target} `));
		if (isNew && !inherited && status === 'unverified')
			notes.push({ kind: 'new-without-evidence', subject: invariant, detail: head.risks[invariant] ?? 'ungraded' });
	}
	return { losses, notes, critical };
}

function comparedClaims({ older, newer, moves, recordNow, evidenceNow }: RevisionPair): Findings & { claims: number } {
	const losses: EvidenceLoss[] = [];
	const notes: EvidenceNote[] = [];
	let claims = 0;
	for (const [evidence, declared] of older.declarations) {
		if (!older.decisions.get(evidence)?.counts) continue;
		const [record] = evidence.split('/');
		const id = evidenceNow(evidence);
		const entry = newer.declarations.get(id);
		for (const { scope, claim } of declared.claims ?? []) {
			claims++;
			const isSecurity = scope === 'security';
			const loss = {
				...{ subject: evidence, record, risk: isSecurity ? 'high' : 'low', critical: isSecurity, was: 'stated' },
			} as const;
			const holders = [...newer.declarations].filter(
				([other, { claims: stated = [] }]) =>
					other.startsWith(`${recordNow(record)}/`) && stated.some((one) => one.claim === claim),
			);
			if (holders.length === 0) {
				const move = moves.get(record);
				const added = (entry?.claims ?? []).filter(
					(one) => one.scope === scope && !(declared.claims ?? []).some((old) => old.claim === one.claim),
				);
				const covers = (entry?.covers ?? []).filter(
					({ invariant }) => !declared.covers.some((old) => old.invariant === invariant),
				);
				const removed = (declared.claims ?? []).filter(
					(one) => one.scope === scope && !(entry?.claims ?? []).some((left) => left.claim === one.claim),
				);
				const isRestated = added.length + covers.length >= removed.length;
				if (isRestated && added.length > 0)
					notes.push({
						kind: 'wording',
						subject: evidence,
						detail: `Was: ${claim} Is: ${added.map((one) => one.claim).join(' / ')}`,
					});
				else if (isRestated && covers.length > 0)
					notes.push({
						kind: 'wording',
						subject: evidence,
						detail: `Was: ${claim} Is covered as: ${covers.map(({ invariant }) => invariant).join(', ')}`,
					});
				else if (move) notes.push({ kind: 'explained-removal', subject: evidence, detail: move.reason });
				else losses.push({ ...loss, kind: 'claim-removed', now: 'gone', detail: `Was (${scope}): ${claim}` });
				continue;
			}
			const states = holders.map(([other]) => newer.decisions.get(other));
			if (states.some((state) => state?.counts)) continue;
			const state = states[0]?.decision ?? 'not-run';
			if (state === 'unavailable')
				notes.push({
					kind: 'environment',
					subject: evidence,
					detail: 'could not run where the ledger was written',
				});
			else
				losses.push({
					...loss,
					kind: state === 'stale' ? 'evidence-stale' : 'evidence-lost',
					now: 'stated',
					detail: `Its check is ${state}. Claim (${scope}): ${claim}`,
				});
		}
	}

	return { losses, notes, claims };
}

function comparedResults({ older, newer }: RevisionPair): EvidenceNote[] {
	const notes: EvidenceNote[] = [];
	const environments = new Map<string, number>();
	for (const [id, before] of older.observations) {
		const after = newer.observations.get(id);
		if (!after) continue;
		if (before.result === 'passed' && after.result === 'passed' && after.counts.passed < before.counts.passed)
			notes.push({
				kind: 'fewer-tests',
				subject: before.evidence,
				detail: `${before.counts.passed} passed, now ${after.counts.passed}`,
			});
		if (environmentOf(before) !== environmentOf(after)) {
			const change = `${environmentOf(before)}; now ${environmentOf(after)}`;
			environments.set(change, (environments.get(change) ?? 0) + 1);
		}
	}
	for (const [detail, count] of environments) notes.push({ kind: 'environment', subject: `${count} results`, detail });

	return notes;
}

export function evidenceRegressions(base: EvidenceRevision, head: EvidenceRevision): EvidenceRegression {
	const pair = pairOf(base, head);
	const guarantees = comparedGuarantees(pair);
	const stated = comparedClaims(pair);
	const losses = [...guarantees.losses, ...stated.losses];
	const notes = [...guarantees.notes, ...stated.notes, ...comparedResults(pair)];
	losses.sort(
		(a, b) =>
			Number(b.critical) - Number(a.critical) ||
			LOSS_KINDS.indexOf(a.kind) - LOSS_KINDS.indexOf(b.kind) ||
			(`${a.subject} ${a.record}` < `${b.subject} ${b.record}` ? -1 : 1),
	);
	notes.sort((a, b) => EVIDENCE_NOTES.indexOf(a.kind) - EVIDENCE_NOTES.indexOf(b.kind));
	return {
		base: base.name,
		head: head.name,
		compared: { guarantees: pair.older.guarantees.size, critical: guarantees.critical, claims: stated.claims },
		losses,
		notes,
	};
}

const cell = (text: string) => text.replaceAll('|', '\\|').replaceAll('\n', ' ');

export function regressionReport({ base, head, compared, losses, notes }: EvidenceRegression): string {
	const table = (rows: readonly EvidenceLoss[]) => [
		'| Lost | Guarantee or claim | Risk | Before | Now | What happened |',
		'|---|---|---|---|---|---|',
		...rows.map(
			({ kind, subject, record, risk, was, now, detail }) =>
				`| ${kind} | \`${subject}\`${subject.split(/[#/]/)[0] !== record ? ` in \`${record}\`` : ''} | ${risk} | ${was} | ${now} | ${cell(detail)} |`,
		),
		'',
	];
	const critical = losses.filter((loss) => loss.critical);
	const lesser = losses.filter((loss) => !loss.critical);
	return [
		'# Evidence lost between two revisions',
		'',
		`From ${base} to ${head}. ${compared.guarantees} guarantees (${compared.critical} critical) and ${compared.claims} stated claims compared.`,
		'',
		`**${critical.length} critical losses**, ${lesser.length} others, ${notes.length} notes.`,
		'',
		...(critical.length > 0 ? ['## Critical', '', ...table(critical)] : []),
		...(lesser.length > 0 ? ['## Not critical', '', ...table(lesser)] : []),
		...(notes.length > 0
			? [
					'## To read, never a failure',
					'',
					'| Change | About | Detail |',
					'|---|---|---|',
					...notes.map(({ kind, subject, detail }) => `| ${kind} | \`${subject}\` | ${cell(detail)} |`),
					'',
				]
			: []),
	].join('\n');
}
