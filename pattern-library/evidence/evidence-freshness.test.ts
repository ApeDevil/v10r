import { describe, expect, it } from 'vitest';
import registryJson from '../registry.json';
import type { Registry } from '../schema.ts';
import { freshnessReport, uncountedEvidence } from './evidence-freshness.ts';
import type { VerificationProjection } from './projection.ts';
import projectionJson from './verification-projection.json';

const registry = registryJson as unknown as Registry;
const projection = projectionJson as unknown as VerificationProjection;
const declared = registry.patterns.flatMap((record) => record.evidence);
const uncounted = uncountedEvidence(registry, projection);

describe('evidence that does not count today', () => {
	it('is every piece the projection does not count, each once', () => {
		const expected = Object.values(projection.records)
			.flatMap((record) => record.evidence.filter((decision) => !decision.counts).map(({ evidence }) => evidence))
			.sort();
		expect(uncounted.map(({ evidence }) => evidence).sort()).toEqual(expected);
	});

	it('adds up to the health totals of the projection', () => {
		const totals: Record<string, number> = {};
		for (const state of uncounted.flatMap(({ states }) => states)) totals[state] = (totals[state] ?? 0) + 1;
		expect(totals).toEqual(projection.summary.health);
	});

	it('never offers a rerun where no runner can record the result', () => {
		const kinds = new Map(
			registry.patterns.flatMap((record) => record.evidence.map((entry) => [`${record.id}/${entry.id}`, entry.kind])),
		);
		for (const { evidence, remedy } of uncounted) {
			const kind = kinds.get(evidence);
			if (kind === 'live-check') expect(remedy).toBe('deployment');
			if (kind === 'workflow-run' || kind === 'measurement') expect(remedy).toBe('no-recorder');
			if (kind === 'showcase') expect(['no-check', 'through-check']).toContain(remedy);
		}
	});
});

describe('the reported origin of a stale result', () => {
	const [record] = registry.patterns.filter((candidate) =>
		candidate.evidence.some((entry) => entry.kind === 'unit-test' && entry.covers.length > 0),
	);
	const entry = record.evidence.find((candidate) => candidate.kind === 'unit-test' && candidate.covers.length > 0);
	const evidence = `${record.id}/${entry?.id}`;
	const withState = (state: 'stale' | 'failed'): VerificationProjection => ({
		...projection,
		records: {
			[record.id]: {
				...projection.records[record.id],
				health: [{ evidence, state, detail: '' }],
				evidence: projection.records[record.id].evidence.map((decision) =>
					decision.evidence === evidence ? { ...decision, decision: state, counts: false } : decision,
				),
			},
		},
	});
	const one: Registry = { ...registry, patterns: [record] };
	const origin = { commit: 'abcdef0123', date: '2026-12-01', changedFiles: ['src/a.ts'], declarationChanged: true };

	it('names the revision and what changed since', () => {
		const stale = uncountedEvidence(one, withState('stale'), () => origin).filter((item) => item.evidence === evidence);
		expect(stale).toEqual([expect.objectContaining({ remedy: 'rerun', states: ['stale'], origin })]);
		expect(freshnessReport(stale, declared.length)).toContain(
			'abcdef01 (2026-12-01); since then: its declaration, `src/a.ts`',
		);
	});

	it('sends a check that failed to repair, not to a rerun', () => {
		const [failed] = uncountedEvidence(one, withState('failed')).filter((item) => item.evidence === evidence);
		expect(failed.remedy).toBe('repair');
	});
});
