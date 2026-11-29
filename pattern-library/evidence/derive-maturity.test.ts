/**
 * POE Slice 5 prototype: maturity derivation against synthetic negative fixtures, and the prototype
 * declaration against today's registry. Each fixture is one way a record could look more verified
 * than it is; each must NOT come out proven.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { invariantDigest } from './content-identity.ts';
import { deriveMaturity, type MaturityInput } from './derive-maturity.ts';
import {
	checkDeclaration,
	type EvidenceDeclaration,
	type KeyedInvariant,
	type LedgerEntry,
	type PatternEvidence,
} from './evidence-model.ts';

const A: KeyedInvariant = { key: 'a', text: 'Requests are refused before any work.' };
const B: KeyedInvariant = { key: 'b', text: 'The same request gives the same bytes.' };
const PARENT: KeyedInvariant = { key: 'p', text: 'Every output is inspected before it leaves.' };
const texts: Record<string, string> = { 'r#a': A.text, 'r#b': B.text, 'parent#p': PARENT.text };

function evidence(id: string, covers: string[], extra: Partial<PatternEvidence> = {}): PatternEvidence {
	return {
		id: `r/${id}`,
		record: 'r',
		kind: 'unit-test',
		ref: { path: `src/${id}.test.ts` },
		covers: { invariants: covers.map((invariant) => ({ invariant })) },
		environments: ['node'],
		...extra,
	};
}

function ran(
	item: PatternEvidence,
	result: LedgerEntry['result'] = 'passed',
	extra: Partial<LedgerEntry> = {},
): LedgerEntry {
	return {
		evidence: item.id,
		record: item.record,
		kind: item.kind,
		result,
		tests: {
			passed: result === 'passed' ? 1 : 0,
			failed: result === 'failed' ? 1 : 0,
			skipped: 0,
			expectedFailures: 0,
		},
		failures: result === 'failed' ? ['r › a: expected 1, got 2'] : [],
		covers: item.covers,
		environment: { runner: 'vitest', runtime: 'node', platform: 'linux-x64', environments: item.environments },
		executedAt: '2026-11-29T10:00:00.000Z',
		contentIdentity: `id-${item.id}`,
		invariantDigests: Object.fromEntries(
			item.covers.invariants.map((c) => [c.invariant, invariantDigest(texts[c.invariant] ?? '')]),
		),
		provenance: { by: 'cloud', command: 'test' },
		...extra,
	};
}

function derive(input: Partial<MaturityInput> & Pick<MaturityInput, 'evidence' | 'ledger'>) {
	return deriveMaturity({
		record: 'r',
		kind: 'pattern',
		hasCode: true,
		invariants: [A, B],
		inherited: [],
		currentIdentity: (id) => `id-${id}`,
		currentDigest: (invariant) => (texts[invariant] ? invariantDigest(texts[invariant]) : undefined),
		...input,
	});
}

const both = [evidence('a', ['r#a']), evidence('b', ['r#b'])];

describe('derived maturity: the positive case', () => {
	it('is proven only when every invariant has an applicable, passing, full machine check', () => {
		const result = derive({ evidence: both, ledger: both.map((item) => ran(item)) });
		expect(result.maturity).toBe('proven');
		expect(result.health).toEqual([]);
	});

	it('takes the latest result per evidence: a newer failure replaces an older pass', () => {
		const ledger = [ran(both[0]), ran(both[1]), ran(both[1], 'failed', { executedAt: '2026-11-29T11:00:00.000Z' })];
		const result = derive({ evidence: both, ledger });
		expect(result.maturity).toBe('demonstrated');
		expect(result.health).toEqual([expect.objectContaining({ evidence: 'r/b', state: 'failed' })]);
	});
});

describe('derived maturity: negative fixtures', () => {
	it('a test that exists but was not executed is not-run, never a pass', () => {
		const result = derive({ evidence: both, ledger: [ran(both[0])] });
		expect(result.maturity).toBe('demonstrated');
		expect(result.invariants.find((i) => i.invariant === 'r#b')?.status).toBe('unverified');
		expect(result.health).toEqual([expect.objectContaining({ evidence: 'r/b', state: 'not-run' })]);
	});

	it('nothing recorded at all leaves the record implemented, not demonstrated', () => {
		const result = derive({ evidence: both, ledger: [] });
		expect(result.maturity).toBe('implemented');
		expect(result.health.map((h) => h.state)).toEqual(['not-run', 'not-run']);
	});

	it.each([
		'skipped',
		'failed',
		'unavailable',
		'not-run',
		'expected-failure',
	] as const)('a %s result proves nothing and stays visible', (state) => {
		const result = derive({ evidence: both, ledger: [ran(both[0]), ran(both[1], state)] });
		expect(result.maturity).not.toBe('proven');
		expect(result.health).toEqual([expect.objectContaining({ evidence: 'r/b', state })]);
	});

	it('a failure keeps its message', () => {
		const result = derive({ evidence: both, ledger: [ran(both[0]), ran(both[1], 'failed')] });
		expect(result.health[0].detail).toContain('expected 1, got 2');
	});

	it('stale evidence: the files it verified changed since it ran', () => {
		const result = derive({
			evidence: both,
			ledger: both.map((item) => ran(item)),
			currentIdentity: (id) => (id === 'r/b' ? 'changed' : `id-${id}`),
		});
		expect(result.maturity).toBe('demonstrated');
		expect(result.health).toEqual([expect.objectContaining({ evidence: 'r/b', state: 'stale' })]);
	});

	it('an invariant whose meaning changed makes the results about it stale, and only those', () => {
		const reworded = { ...texts, 'r#b': 'The same request gives similar bytes.' };
		const result = derive({
			evidence: both,
			ledger: both.map((item) => ran(item)),
			currentDigest: (invariant) => (reworded[invariant] ? invariantDigest(reworded[invariant]) : undefined),
		});
		expect(result.maturity).toBe('demonstrated');
		expect(result.health).toEqual([
			expect.objectContaining({ evidence: 'r/b', state: 'stale', detail: expect.stringContaining('r#b') }),
		]);
		expect(result.invariants.find((i) => i.invariant === 'r#a')?.status).toBe('verified');
	});

	it('partial coverage never proves the invariant and names the gap', () => {
		const partial = evidence('b', [], {
			covers: { invariants: [{ invariant: 'r#b', partial: 'one process only' }] },
		});
		const result = derive({ evidence: [both[0], partial], ledger: [ran(both[0]), ran(partial)] });
		expect(result.maturity).toBe('demonstrated');
		expect(result.invariants.find((i) => i.invariant === 'r#b')).toMatchObject({
			status: 'partial',
			gap: 'one process only',
		});
	});

	it("incorrect inheritance: the generalization's passing check does not prove the specialization", () => {
		const parentCheck: PatternEvidence = { ...evidence('p', ['parent#p']), id: 'parent/p', record: 'parent' };
		const result = derive({
			evidence: both,
			inherited: [{ origin: 'parent', invariant: PARENT }],
			// The parent's result is in the ledger, but only THIS record's evidence is consulted.
			ledger: [...both.map((item) => ran(item)), ran(parentCheck)],
		});
		expect(result.maturity).toBe('demonstrated');
		expect(result.invariants.find((i) => i.invariant === 'parent#p')).toMatchObject({
			inherited: true,
			status: 'unverified',
		});
	});

	it('an inherited invariant verified by evidence of this record can complete the proof', () => {
		const own = evidence('p', ['parent#p']);
		const result = derive({
			evidence: [...both, own],
			inherited: [{ origin: 'parent', invariant: PARENT }],
			ledger: [...both, own].map((item) => ran(item)),
		});
		expect(result.maturity).toBe('proven');
	});

	it('a showcase with no verified execution demonstrates nothing', () => {
		const showcase: PatternEvidence = {
			...evidence('showcase', []),
			kind: 'showcase',
			ref: { path: '/showcases/x' },
			verifiedBy: 'r/showcase-browser',
		};
		const result = derive({ evidence: [showcase], ledger: [] });
		expect(result.maturity).toBe('implemented');
		expect(result.health).toEqual([expect.objectContaining({ evidence: 'r/showcase', state: 'unverified-showcase' })]);
	});

	it('a showcase whose executed check passed demonstrates, and still proves no invariant', () => {
		const check: PatternEvidence = { ...evidence('showcase-browser', []), kind: 'browser-test' };
		check.covers.claims = [{ scope: 'integration', claim: 'the route renders and answers' }];
		const showcase: PatternEvidence = {
			...evidence('showcase', []),
			kind: 'showcase',
			ref: { path: '/showcases/x' },
			verifiedBy: check.id,
		};
		const result = derive({ evidence: [showcase, check], ledger: [ran(check)] });
		expect(result.maturity).toBe('demonstrated');
		expect(result.invariants.every((i) => i.status === 'unverified')).toBe(true);
	});

	it('a passing check that covers nothing (an unrelated test) demonstrates nothing', () => {
		const unrelated = evidence('unrelated', []);
		const result = derive({ evidence: [unrelated], ledger: [ran(unrelated)] });
		expect(result.maturity).toBe('implemented');
	});

	it('a record with no invariants is never proven, however much passes', () => {
		const claim = evidence('claim', [], { covers: { invariants: [], claims: [{ scope: 'capability', claim: 'x' }] } });
		const result = derive({ invariants: [], evidence: [claim], ledger: [ran(claim)] });
		expect(result.maturity).toBe('demonstrated');
		expect(result.reason).toContain('declares no invariant');
	});

	it('a measurement or a live check demonstrates but verifies no invariant', () => {
		const measured: PatternEvidence = { ...evidence('bench', ['r#a', 'r#b']), kind: 'measurement' };
		const result = derive({ evidence: [measured], ledger: [ran(measured)] });
		expect(result.maturity).toBe('demonstrated');
		expect(result.invariants.every((i) => i.status === 'unverified')).toBe(true);
	});

	it('no code refs is planned, whatever the ledger holds', () => {
		expect(derive({ hasCode: false, evidence: both, ledger: both.map((item) => ran(item)) }).maturity).toBe('planned');
	});
});

describe('derived maturity: principles', () => {
	it('is planned until conformance is shown, then demonstrated — never implemented or proven', () => {
		const review: PatternEvidence = { ...evidence('review', ['r#a']), kind: 'conformance-check' };
		expect(derive({ kind: 'principle', evidence: [review], ledger: [] }).maturity).toBe('planned');
		const shown = derive({ kind: 'principle', evidence: [review], ledger: [ran(review)] });
		expect(shown.maturity).toBe('demonstrated');
		expect(derive({ kind: 'principle', evidence: both, ledger: both.map((item) => ran(item)) }).maturity).toBe(
			'demonstrated',
		);
	});
});

describe('the prototype declaration', () => {
	const root = join(import.meta.dirname, '..', '..');
	const registry = JSON.parse(readFileSync(join(root, 'pattern-library', 'registry.json'), 'utf8')) as {
		patterns: { id: string; invariants?: string[]; tests?: { path: string }[] }[];
	};
	const byId = new Map(registry.patterns.map((record) => [record.id, record]));
	const declaration = JSON.parse(
		readFileSync(join(import.meta.dirname, 'prototype-evidence.json'), 'utf8'),
	) as EvidenceDeclaration;
	const check = (candidate: EvidenceDeclaration) =>
		checkDeclaration(
			candidate,
			(id) => byId.get(id)?.invariants ?? (byId.has(id) ? [] : undefined),
			(id) => (byId.get(id)?.tests ?? []).map((test) => test.path),
		);

	it("keys every registry invariant of its three records, by today's text", () => {
		expect(check(declaration)).toEqual([]);
	});

	it('a reworded or reordered registry invariant is caught by its key, not by its position', () => {
		const reworded = structuredClone(declaration);
		const first = reworded.records['asset-production-engine'].invariants[0];
		first.text = `${first.text} (reworded)`;
		expect(check(reworded).join('\n')).toMatch(/asset-production-engine#strict-request: its text is not one/);
		const reordered = structuredClone(declaration);
		reordered.records['asset-production-engine'].invariants.reverse();
		expect(check(reordered)).toEqual([]);
	});

	it("citing another record's test without a shared-scope reason is refused", () => {
		const unjustified = structuredClone(declaration);
		const shared = unjustified.records['agentic-parametric-modeling'].evidence.find((e) => e.sharedScope);
		if (!shared) throw new Error('the prototype has a shared-scope entry');
		delete shared.sharedScope;
		expect(check(unjustified).join('\n')).toMatch(/shared evidence needs "sharedScope.why"/);
	});

	it('a showcase without an executed check is refused outright', () => {
		const bare = structuredClone(declaration);
		const showcase = bare.records['agentic-parametric-modeling'].evidence.find((e) => e.kind === 'showcase');
		if (!showcase) throw new Error('the prototype has a showcase');
		delete showcase.verifiedBy;
		expect(check(bare).join('\n')).toMatch(/a showcase needs "verifiedBy"/);
	});
});
