/**
 * Attaching the verification projection to the registry (POE Slice 6). Every loader goes through
 * here — `load.ts` (off disk: the offline MCP, scripts, gates) and the app's static import
 * (`src/lib/server/patterns/registry.ts`) — so no reader can pair a registry with a projection made
 * from another version of it.
 *
 * Before attaching, the projection must:
 * - be the current format (`PROJECTION_FORMAT`);
 * - name the registry it was derived from (`registry`), and that digest must equal the digest of the
 *   registry being loaded (`registryDigest`, over the authored records only — never a circular digest);
 * - cover exactly the registry's records, each with a derived maturity;
 * - correspond to each record (Slice 7): exactly its own and inherited invariant ids (inherited flag
 *   right, a recognized status, `by` naming only the record's evidence), exactly its declared
 *   evidence in order with the declared kinds, recognized decisions, results and health states, and
 *   summary counts equal to the records'. A digest only says which registry it claims to be about;
 *   a malformed body with the right digest is still refused, so it never supplies valid-looking states.
 * A projection that fails any of these is NOT attached: the registry loads with `verificationRefused`
 * saying why, and every surface reads `unassessed` instead of a grade that belongs to other knowledge.
 *
 * The build-time gate (`patterns:evidence --check`) still decides whether the projection is current
 * for today's FILES; this decides whether it is about this REGISTRY. Server-side only (`node:crypto`
 * through `registry-digest.ts`); filesystem-free, so the offline MCP needs nothing but the two files.
 */
import { graphOf, type PatternGraph } from '../pattern-graph.ts';
import { registryDigest } from '../registry-digest.ts';
import type { Registry } from '../schema.ts';
import { DERIVED_MATURITIES, EVIDENCE_DECISIONS, HEALTH_STATES, INVARIANT_STATUSES } from './derive-maturity.ts';
import { globalEvidenceId, LEDGER_RESULTS } from './evidence-model.ts';
import { PROJECTION_FORMAT, type RecordVerification, type VerificationProjection } from './projection.ts';

const among = (values: readonly unknown[], value: unknown) => values.includes(value);
const isList = (value: unknown): value is unknown[] => Array.isArray(value);
const isText = (value: unknown) => typeof value === 'string';

/** Why one record's derivation does not correspond to the authored record, or []. */
function recordProblems(
	byId: ReadonlyMap<string, Registry['patterns'][number]>,
	graph: PatternGraph,
	id: string,
	value: unknown,
): string[] {
	const record = byId.get(id);
	if (!record) return [];
	if (typeof value !== 'object' || value === null) return [`${id}: derivation is not an object`];
	const entry = value as Partial<RecordVerification>;
	const problems: string[] = [];
	const at = (detail: string) => problems.push(`${id}: ${detail}`);
	if (!isText(entry.reason)) at('reason is not text');
	if (!isList(entry.invariants) || !isList(entry.evidence) || !isList(entry.health)) {
		at('invariants, evidence and health must be lists');
		return problems;
	}
	const refs = record.evidence.map((evidence) => globalEvidenceId(id, evidence.id));
	const expected = [
		...record.invariants.map((invariant) => ({ id: `${id}#${invariant.key}`, inherited: false })),
		...graph.generalizations(id).flatMap((origin) =>
			(byId.get(origin)?.invariants ?? []).map((invariant) => ({
				id: `${origin}#${invariant.key}`,
				inherited: true,
			})),
		),
	];
	const got = entry.invariants as Partial<RecordVerification['invariants'][number]>[];
	const gotIds = got.map((invariant) => invariant?.invariant);
	if (gotIds.join('\n') !== expected.map((invariant) => invariant.id).join('\n')) {
		const missing = expected.filter((invariant) => !gotIds.includes(invariant.id)).map((invariant) => invariant.id);
		const extra = gotIds.filter((gotId) => !expected.some((invariant) => invariant.id === gotId));
		at(
			`invariants do not correspond (expected own then inherited, in order)${missing.length ? `; missing ${missing.slice(0, 3).join(', ')}` : ''}${extra.length ? `; not declared ${extra.slice(0, 3).map(String).join(', ')}` : ''}`,
		);
	}
	got.forEach((invariant, index) => {
		const want = expected[index];
		if (want && invariant?.invariant === want.id && invariant.inherited !== want.inherited)
			at(`${want.id}: inherited is ${String(invariant.inherited)}, the registry says ${want.inherited}`);
		if (!among(INVARIANT_STATUSES, invariant?.status))
			at(`${String(invariant?.invariant)}: status ${String(invariant?.status)} is not an invariant status`);
		if (!isList(invariant?.by) || invariant.by.some((ref) => !refs.includes(ref as string)))
			at(`${String(invariant?.invariant)}: by names evidence this record does not declare`);
	});
	const decisions = entry.evidence as Partial<RecordVerification['evidence'][number]>[];
	if (decisions.map((decision) => decision?.evidence).join('\n') !== refs.join('\n'))
		at(`evidence does not correspond to the declared evidence (${refs.length} declared, ${decisions.length} derived)`);
	const invariantIds = expected.map((invariant) => invariant.id);
	decisions.forEach((decision, index) => {
		const declared = record.evidence[index];
		const ref = String(decision?.evidence);
		if (declared && decision?.kind !== declared.kind)
			at(`${ref}: kind ${String(decision?.kind)}, declared ${declared.kind}`);
		if (!among(EVIDENCE_DECISIONS, decision?.decision))
			at(`${ref}: decision ${String(decision?.decision)} is not an evidence decision`);
		if (!among([...LEDGER_RESULTS, 'none'], decision?.result))
			at(`${ref}: result ${String(decision?.result)} is not a ledger result`);
		if (typeof decision?.counts !== 'boolean') at(`${ref}: counts is not a boolean`);
		for (const field of ['verifies', 'partial'] as const) {
			const list = decision?.[field];
			if (!isList(list) || list.some((invariant) => !invariantIds.includes(invariant as string)))
				at(`${ref}: ${field} names an invariant the record does not hold`);
		}
		if (!isList(decision?.observed) || !isList(decision?.unobserved)) at(`${ref}: environments are not lists`);
		const via =
			declared?.kind === 'showcase' && declared.verifiedBy ? globalEvidenceId(id, declared.verifiedBy) : undefined;
		if (via !== decision?.via?.evidence) at(`${ref}: via ${String(decision?.via?.evidence)}, declared ${String(via)}`);
	});
	for (const finding of entry.health as Partial<RecordVerification['health'][number]>[]) {
		if (!among(HEALTH_STATES, finding?.state)) at(`health state ${String(finding?.state)} is not a health state`);
		if (!refs.includes(finding?.evidence as string))
			at(`health names evidence ${String(finding?.evidence)} it does not declare`);
	}
	return problems;
}

/** Summary counts recomputed from the records; a mismatch means the body was not derived as one. */
function summaryProblems(p: Partial<VerificationProjection>): string[] {
	const records = Object.values(p.records ?? {}) as Partial<RecordVerification>[];
	const summary = p.summary;
	if (!summary || typeof summary !== 'object') return ['the projection has no summary'];
	const problems: string[] = [];
	for (const maturity of DERIVED_MATURITIES) {
		const count = records.filter((entry) => entry?.maturity === maturity).length;
		if (summary.maturity?.[maturity] !== count)
			problems.push(`summary says ${String(summary.maturity?.[maturity])} ${maturity}, the records ${count}`);
	}
	const own = records.flatMap((entry) =>
		(isList(entry?.invariants) ? entry.invariants : []).filter((i) => !i?.inherited),
	);
	for (const status of INVARIANT_STATUSES) {
		const count = own.filter((invariant) => invariant?.status === status).length;
		if (summary.invariants?.[status] !== count)
			problems.push(`summary says ${String(summary.invariants?.[status])} ${status} invariants, the records ${count}`);
	}
	const states = records.flatMap((entry) => (isList(entry?.health) ? entry.health : []).map((f) => f?.state));
	for (const state of new Set([...states, ...Object.keys(summary.health ?? {})])) {
		const count = states.filter((s) => s === state).length;
		if ((summary.health?.[state as keyof typeof summary.health] ?? 0) !== count)
			problems.push(`summary health ${String(state)} does not match the records (${count})`);
	}
	return problems;
}

/** Why `projection` does not belong to `registry`, or [] when it does. */
export function projectionProblems(registry: Registry, projection: unknown): string[] {
	if (typeof projection !== 'object' || projection === null) return ['the projection is not an object'];
	const p = projection as Partial<VerificationProjection>;
	const problems: string[] = [];
	if (p.format !== PROJECTION_FORMAT)
		problems.push(`projection format ${String(p.format)} is not ${PROJECTION_FORMAT}`);
	const digest = registryDigest(registry);
	if (p.registry !== digest) {
		problems.push(
			`the projection was derived from registry ${String(p.registry)}, not this registry (${digest}) — run \`bun run patterns:evidence --derive\``,
		);
	}
	const records = p.records && typeof p.records === 'object' ? p.records : {};
	const ids = new Set(registry.patterns.map((record) => record.id));
	const missing = [...ids].filter((id) => !(id in records));
	const extra = Object.keys(records).filter((id) => !ids.has(id));
	if (missing.length > 0)
		problems.push(`no derivation for ${missing.length} record(s): ${missing.slice(0, 5).join(', ')}`);
	if (extra.length > 0) problems.push(`derivations for records not in the registry: ${extra.slice(0, 5).join(', ')}`);
	const ungraded = Object.entries(records)
		.filter(
			([, entry]) => !(DERIVED_MATURITIES as readonly unknown[]).includes((entry as { maturity?: unknown })?.maturity),
		)
		.map(([id]) => id);
	if (ungraded.length > 0) problems.push(`no derived maturity for: ${ungraded.slice(0, 5).join(', ')}`);
	const byId = new Map(registry.patterns.map((record) => [record.id, record]));
	// The generalization chain comes from the graph, the one walker of relationships.
	const graph = graphOf(registry);
	const body = Object.entries(records).flatMap(([id, entry]) => recordProblems(byId, graph, id, entry));
	problems.push(...body.slice(0, 10), ...(body.length > 10 ? [`… and ${body.length - 10} more`] : []));
	problems.push(...summaryProblems(p));
	return problems;
}

/**
 * The registry as every reader sees it: the authored records with the generated projection attached
 * when it belongs to them, or with `verificationRefused` when it does not.
 */
export function withVerification(registry: Registry, projection: unknown): Registry {
	const problems = projectionProblems(registry, projection);
	if (problems.length > 0) {
		const { verification: _dropped, ...authored } = registry;
		return { ...authored, verificationRefused: problems };
	}
	return { ...registry, verification: projection as VerificationProjection };
}
