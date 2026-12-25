/**
 * Derived maturity and verification health against synthetic negative fixtures. Each
 * fixture is one way a record could look more verified than it is; each must NOT come out proven.
 */
import { describe, expect, it } from 'vitest';
import { deriveMaturity, type MaturityInput } from './derive-maturity.ts';
import { type KeyedInvariant, type LedgerObservation, laneOf, type PatternEvidence } from './evidence-model.ts';
import { invariantDigestOf } from './invariant-digest.ts';

const A: KeyedInvariant = { key: 'a', text: 'Requests are refused before any work.' };
const B: KeyedInvariant = { key: 'b', text: 'The same request gives the same bytes.' };
const PARENT: KeyedInvariant = { key: 'p', text: 'Every output is inspected before it leaves.' };
const texts: Record<string, string> = { 'r#a': A.text, 'r#b': B.text, 'parent#p': PARENT.text };

function evidence(id: string, covers: string[], extra: Partial<PatternEvidence> = {}): PatternEvidence {
	return {
		id,
		ref: `r/${id}`,
		record: 'r',
		kind: 'unit-test',
		path: `src/${id}.test.ts`,
		covers: covers.map((invariant) => ({ invariant })),
		environments: ['node'],
		...extra,
	};
}

function ran(
	item: PatternEvidence,
	result: LedgerObservation['result'] = 'passed',
	extra: Partial<LedgerObservation> = {},
): LedgerObservation {
	return {
		evidence: item.ref,
		record: item.record,
		kind: item.kind,
		lane: laneOf(item),
		result,
		counts: {
			passed: result === 'passed' ? 1 : 0,
			failed: result === 'failed' ? 1 : 0,
			expectedFailures: result === 'expected-failure' ? 1 : 0,
			unexpectedPasses: 0,
			skipped: result === 'skipped' ? 1 : 0,
			missing: 0,
		},
		missing: [],
		failures: result === 'failed' ? ['r > a: expected 1, got 2'] : [],
		covers: item.covers,
		declaredEnvironments: item.environments,
		observed: { runner: 'vitest 4', runtime: 'node 24', platform: 'linux-x64', environments: item.environments },
		executedAt: '2026-11-29T10:00:00.000Z',
		contentIdentity: `id-${item.ref}`,
		packages: {},
		invariantDigests: Object.fromEntries(
			item.covers.map((c) => {
				const id = c.invariant.includes('#') ? c.invariant : `r#${c.invariant}`;
				return [id, invariantDigestOf(texts[id] ?? '')];
			}),
		),
		provenance: { by: 'cloud', command: 'test' },
		...extra,
	};
}

function input(
	evidenceList: PatternEvidence[],
	observations: LedgerObservation[],
	extra: Partial<MaturityInput> = {},
): MaturityInput {
	return {
		record: 'r',
		kind: 'pattern',
		hasCode: true,
		invariants: [A, B],
		inherited: [],
		evidence: evidenceList,
		observations,
		currentIdentity: (item) => ({ identity: `id-${item.ref}`, missing: [] }),
		currentDigest: (id) => (texts[id] ? invariantDigestOf(texts[id]) : undefined),
		...extra,
	};
}

describe('derived maturity: the positive case', () => {
	it('is proven only when every invariant has an applicable, passing, full machine check', () => {
		const both = evidence('both', ['a', 'b']);
		const derived = deriveMaturity(input([both], [ran(both)]));
		expect(derived.maturity).toBe('proven');
		expect(derived.health).toEqual([]);
	});
});

describe('derived maturity: negative fixtures', () => {
	it('a declared check with no observation is not-run, never a pass', () => {
		const both = evidence('both', ['a', 'b']);
		const derived = deriveMaturity(input([both], []));
		expect(derived.maturity).toBe('implemented');
		expect(derived.health.map((finding) => finding.state)).toEqual(['not-run']);
	});

	it('a failure keeps its message and marks the invariants failing', () => {
		const both = evidence('both', ['a', 'b']);
		const derived = deriveMaturity(input([both], [ran(both, 'failed')]));
		expect(derived.maturity).toBe('implemented');
		expect(derived.invariants.every((entry) => entry.status === 'failing')).toBe(true);
		expect(derived.health[0].detail).toContain('expected 1, got 2');
	});

	it('an expected failure blocks proof and never verifies what it covers', () => {
		const a = evidence('a', ['a']);
		const b = evidence('b', ['b']);
		const derived = deriveMaturity(input([a, b], [ran(a), ran(b, 'expected-failure')]));
		expect(derived.maturity).toBe('demonstrated');
		expect(derived.invariants.find((entry) => entry.invariant === 'r#b')?.status).toBe('failing');
		expect(derived.health.map((finding) => finding.state)).toEqual(['expected-failure']);
	});

	it('an incomplete run (a module error, a missing test) blocks proof', () => {
		const both = evidence('both', ['a', 'b']);
		const derived = deriveMaturity(input([both], [ran(both, 'incomplete', { missing: ['r > gone'] })]));
		expect(derived.maturity).not.toBe('proven');
		expect(derived.health[0]).toMatchObject({ state: 'incomplete' });
		expect(derived.health[0].detail).toContain('did not run: r > gone');
	});

	it('a skipped check verifies nothing', () => {
		const both = evidence('both', ['a', 'b']);
		const derived = deriveMaturity(input([both], [ran(both, 'skipped')]));
		expect(derived.maturity).toBe('implemented');
		expect(derived.health[0].state).toBe('skipped');
	});

	it('stale evidence: the files it verified changed since it ran', () => {
		const both = evidence('both', ['a', 'b']);
		const derived = deriveMaturity(
			input([both], [ran(both)], { currentIdentity: () => ({ identity: 'changed', missing: [] }) }),
		);
		expect(derived.maturity).toBe('implemented');
		expect(derived.health[0].state).toBe('stale');
	});

	it('a missing required file never counts as applicable', () => {
		const both = evidence('both', ['a', 'b']);
		const derived = deriveMaturity(
			input([both], [ran(both)], {
				currentIdentity: (item) => ({ identity: `id-${item.ref}`, missing: ['src/gone.ts'] }),
			}),
		);
		expect(derived.maturity).toBe('implemented');
		expect(derived.health[0]).toMatchObject({ state: 'missing-file' });
	});

	it('an invariant whose meaning changed makes the results about it stale', () => {
		const a = evidence('a', ['a']);
		const b = evidence('b', ['b']);
		const derived = deriveMaturity(
			input([a, b], [ran(a), ran(b)], {
				currentDigest: (id) => (id === 'r#b' ? invariantDigestOf('reworded') : invariantDigestOf(texts[id] ?? '')),
			}),
		);
		expect(derived.health).toEqual([expect.objectContaining({ evidence: 'r/b', state: 'stale' })]);
		expect(derived.invariants.find((entry) => entry.invariant === 'r#a')?.status).toBe('verified');
	});

	it('partial coverage never proves the invariant and names the gap', () => {
		const a = evidence('a', ['a']);
		const b = evidence('b', [], { covers: [{ invariant: 'b', partial: 'only the cached path' }] });
		const derived = deriveMaturity(input([a, b], [ran(a), ran(b)]));
		expect(derived.maturity).toBe('demonstrated');
		expect(derived.invariants.find((entry) => entry.invariant === 'r#b')).toMatchObject({
			status: 'partial',
			gap: 'only the cached path',
		});
	});

	it('several partial checks never add up to full coverage on their own', () => {
		const one = evidence('one', [], { covers: [{ invariant: 'a', partial: 'the refusal status only' }] });
		const two = evidence('two', [], { covers: [{ invariant: 'a', partial: 'the no-work side only' }] });
		const both = evidence('b', ['b']);
		const derived = deriveMaturity(input([one, two, both], [ran(one), ran(two), ran(both)]));
		expect(derived.invariants.find((entry) => entry.invariant === 'r#a')?.status).toBe('partial');
		expect(derived.maturity).toBe('demonstrated');
	});

	it('a reviewed combined group does establish full coverage', () => {
		const one = evidence('one', ['a']);
		const two = evidence('two', ['a']);
		const grouped: KeyedInvariant = {
			...A,
			combined: { evidence: ['one', 'two'], why: 'the status check and the no-work check together are the contract' },
		};
		const one2 = { ...one, covers: [{ invariant: 'a', partial: 'the refusal status only' }] };
		const two2 = { ...two, covers: [{ invariant: 'a', partial: 'the no-work side only' }] };
		const both = evidence('b', ['b']);
		const derived = deriveMaturity(
			input([one2, two2, both], [ran(one2), ran(two2), ran(both)], { invariants: [grouped, B] }),
		);
		expect(derived.invariants.find((entry) => entry.invariant === 'r#a')?.status).toBe('verified');
		expect(derived.maturity).toBe('proven');
	});

	describe('a combined group establishes nothing unless every member holds', () => {
		const why = 'the status check and the no-work check together are the contract';
		const part = (id: string, gap: string, extra: Partial<PatternEvidence> = {}) =>
			evidence(id, [], { covers: [{ invariant: 'a', partial: gap }], ...extra });
		const grouped = (members: string[]): KeyedInvariant => ({ ...A, combined: { evidence: members, why } });
		const statusOf = (derived: ReturnType<typeof deriveMaturity>) =>
			derived.invariants.find((entry) => entry.invariant === 'r#a')?.status;

		it('a measurement member never establishes machine verification', () => {
			const one = part('one', 'the refusal status only');
			const numbers = part('numbers', 'timings under load only', { kind: 'measurement', path: 'docs/perf.md' });
			const derived = deriveMaturity(
				input([one, numbers], [ran(one), ran(numbers)], { invariants: [grouped(['one', 'numbers']), B] }),
			);
			expect(statusOf(derived)).toBe('partial');
		});

		it('a showcase or live check member never establishes machine verification', () => {
			const one = part('one', 'the refusal status only');
			const live = part('live', 'production answered 401 only', { kind: 'live-check', path: 'https://x.test' });
			const derived = deriveMaturity(
				input([one, live], [ran(one), ran(live)], { invariants: [grouped(['one', 'live']), B] }),
			);
			expect(statusOf(derived)).toBe('partial');
		});

		it('naming the same check twice is not two checks', () => {
			const one = part('one', 'the refusal status only');
			const derived = deriveMaturity(input([one], [ran(one)], { invariants: [grouped(['one', 'one']), B] }));
			expect(statusOf(derived)).toBe('partial');
		});

		it('a member without a passing observation leaves the group open', () => {
			const one = part('one', 'the refusal status only');
			const two = part('two', 'the no-work side only');
			const derived = deriveMaturity(
				input([one, two], [ran(one), ran(two, 'skipped')], { invariants: [grouped(['one', 'two']), B] }),
			);
			expect(statusOf(derived)).toBe('partial');
		});

		it('a stale member leaves the group open', () => {
			const one = part('one', 'the refusal status only');
			const two = part('two', 'the no-work side only');
			const derived = deriveMaturity(
				input([one, two], [ran(one), ran(two, 'passed', { contentIdentity: 'id-older' })], {
					invariants: [grouped(['one', 'two']), B],
				}),
			);
			expect(statusOf(derived)).toBe('partial');
		});

		it('a member not observed in an environment it declares leaves the group open', () => {
			const one = part('one', 'the refusal status only');
			const two = part('two', 'the no-work side only', { environments: ['node', 'pglite'] });
			const observed = ran(two);
			observed.observed = { ...observed.observed, environments: ['node'] };
			const derived = deriveMaturity(
				input([one, two], [ran(one), observed], { invariants: [grouped(['one', 'two']), B] }),
			);
			expect(statusOf(derived)).toBe('partial');
		});

		it('a member that does not cover the invariant leaves the group open', () => {
			const one = part('one', 'the refusal status only');
			const other = evidence('other', ['b']);
			const derived = deriveMaturity(
				input([one, other], [ran(one), ran(other)], { invariants: [grouped(['one', 'other']), B] }),
			);
			expect(statusOf(derived)).toBe('partial');
		});
	});

	it('a declared environment the runner did not observe leaves coverage partial', () => {
		const both = evidence('both', ['a', 'b'], { environments: ['node', 'browser'] });
		const observation = ran(both);
		observation.observed = { ...observation.observed, environments: ['node'] };
		const derived = deriveMaturity(input([both], [observation]));
		expect(derived.maturity).toBe('demonstrated');
		expect(derived.invariants[0].gap).toContain('browser not observed');
	});

	it("a generalization's passing check does not prove the specialization", () => {
		const own = evidence('own', ['a', 'b']);
		const derived = deriveMaturity(input([own], [ran(own)], { inherited: [{ origin: 'parent', invariant: PARENT }] }));
		expect(derived.invariants.find((entry) => entry.invariant === 'parent#p')?.status).toBe('unverified');
		expect(derived.maturity).toBe('demonstrated');
	});

	it('an inherited invariant verified by evidence of this record can complete the proof', () => {
		const own = evidence('own', ['a', 'b', 'parent#p']);
		const derived = deriveMaturity(input([own], [ran(own)], { inherited: [{ origin: 'parent', invariant: PARENT }] }));
		expect(derived.maturity).toBe('proven');
	});

	it('a showcase with no executed check demonstrates nothing', () => {
		const showcase = evidence('showcase-x', [], { kind: 'showcase', path: '/showcases/x', environments: ['browser'] });
		const derived = deriveMaturity(input([showcase], []));
		expect(derived.maturity).toBe('implemented');
		expect(derived.health[0].state).toBe('unverified-showcase');
	});

	it('a showcase whose executed check passed demonstrates, and still proves no invariant', () => {
		const spec = evidence('browser-x', [], {
			kind: 'browser-test',
			path: 'tests/browser/x.spec.ts',
			routes: ['/showcases/x'],
			claims: [{ claim: 'the showcase renders and responds', scope: 'capability' }],
			environments: ['browser'],
		});
		const showcase = evidence('showcase-x', [], {
			kind: 'showcase',
			path: '/showcases/x',
			verifiedBy: 'browser-x',
			environments: ['browser'],
		});
		const derived = deriveMaturity(input([spec, showcase], [ran(spec)]));
		expect(derived.maturity).toBe('demonstrated');
		expect(derived.invariants.every((entry) => entry.status === 'unverified')).toBe(true);
	});

	it('a passing check that covers nothing (an unrelated test) demonstrates nothing', () => {
		const loose = evidence('loose', [], { note: 'unscoped: imports the module' });
		const derived = deriveMaturity(input([loose], [ran(loose)]));
		expect(derived.maturity).toBe('implemented');
		expect(derived.health[0].state).toBe('unscoped');
	});

	it('a record with no invariants is never proven, however much passes', () => {
		const claim = evidence('claim', [], { claims: [{ claim: 'the happy path renders', scope: 'capability' }] });
		const derived = deriveMaturity(input([claim], [ran(claim)], { invariants: [] }));
		expect(derived.maturity).toBe('demonstrated');
	});

	it('an invalid observation is never used', () => {
		const both = evidence('both', ['a', 'b']);
		const derived = deriveMaturity(
			input([both], [], { invalid: new Map([['r/both', ['lane vitest cannot observe a live-check']]]) }),
		);
		expect(derived.maturity).toBe('implemented');
		expect(derived.health[0].state).toBe('invalid-observation');
	});

	it('no code refs is planned, whatever the ledger holds', () => {
		const both = evidence('both', ['a', 'b']);
		expect(deriveMaturity(input([both], [ran(both)], { hasCode: false })).maturity).toBe('planned');
	});
});

describe('derived maturity: principles', () => {
	it('is planned until conformance is shown, then demonstrated — never implemented or proven', () => {
		const check = evidence('conformance', ['a', 'b'], { kind: 'conformance-check' });
		expect(deriveMaturity(input([check], [], { kind: 'principle' })).maturity).toBe('planned');
		expect(deriveMaturity(input([check], [ran(check)], { kind: 'principle' })).maturity).toBe('demonstrated');
	});
});

/**
 * The derivation decides each evidence once; the projection serializes the decision. These
 * fixtures pin each decision, positive and negative, so no surface has to reconstruct it.
 */
describe('evidence decisions', () => {
	const decision = (derived: ReturnType<typeof deriveMaturity>, ref: string) =>
		derived.evidence.find((entry) => entry.evidence === ref);

	it('one decision per declared evidence, in declaration order', () => {
		const first = evidence('first', ['a']);
		const second = evidence('second', ['b']);
		const derived = deriveMaturity(input([first, second], [ran(first)]));
		expect(derived.evidence.map((entry) => entry.evidence)).toEqual(['r/first', 'r/second']);
	});

	it('a full passing check verifies, naming what it verifies, and counts', () => {
		const both = evidence('both', ['a', 'b']);
		const d = decision(deriveMaturity(input([both], [ran(both)])), 'r/both');
		expect(d).toMatchObject({
			decision: 'verifies',
			counts: true,
			result: 'passed',
			verifies: ['r#a', 'r#b'],
			partial: [],
		});
		expect(d?.observed).toEqual(['node']);
	});

	it('partial scope partially verifies, and never verifies', () => {
		const part = { ...evidence('part', []), covers: [{ invariant: 'a', partial: 'happy path only' }] };
		const d = decision(deriveMaturity(input([part], [ran(part)])), 'r/part');
		expect(d).toMatchObject({ decision: 'partially-verifies', verifies: [], partial: ['r#a'] });
	});

	it('a declared environment the runner did not observe is named, and leaves it partial', () => {
		const two = evidence('two', ['a'], { environments: ['node', 'browser'] });
		const observed = ran(two, 'passed', {
			observed: { runner: 'vitest 4', runtime: 'node 24', platform: 'linux-x64', environments: ['node'] },
		});
		const d = decision(deriveMaturity(input([two], [observed])), 'r/two');
		expect(d).toMatchObject({ decision: 'partially-verifies', observed: ['node'], unobserved: ['browser'] });
	});

	it('a check of one part still partially verifies what another check verifies whole', () => {
		const whole = evidence('whole', ['a']);
		const part = evidence('part', []);
		part.covers = [{ invariant: 'a', partial: 'one input' }];
		const derived = deriveMaturity(input([whole, part], [ran(whole), ran(part)]));
		expect(derived.invariants.find((entry) => entry.invariant === 'r#a')).toMatchObject({
			status: 'verified',
			by: ['r/whole'],
		});
		expect(decision(derived, 'r/part')).toMatchObject({
			decision: 'partially-verifies',
			counts: true,
			verifies: [],
			partial: ['r#a'],
		});
	});

	it('a passing check with claims and no invariant coverage supports claims only', () => {
		const claim = evidence('claim', [], { claims: [{ claim: 'renders', scope: 'capability' }] });
		expect(decision(deriveMaturity(input([claim], [ran(claim)])), 'r/claim')?.decision).toBe('supports-claims');
	});

	it('a passing check that declares no scope is unscoped and does not count', () => {
		const loose = evidence('loose', []);
		expect(decision(deriveMaturity(input([loose], [ran(loose)])), 'r/loose')).toMatchObject({
			decision: 'unscoped',
			counts: false,
		});
	});

	it('a showcase through its passing check demonstrates: no own result, the check named, nothing verified', () => {
		const spec = evidence('browser-x', ['a'], { kind: 'browser-test', environments: ['browser'] });
		const showcase = evidence('showcase-x', [], {
			kind: 'showcase',
			path: '/x',
			verifiedBy: 'browser-x',
			environments: ['browser'],
		});
		const derived = deriveMaturity(input([spec, showcase], [ran(spec)]));
		expect(decision(derived, 'r/showcase-x')).toMatchObject({
			decision: 'demonstrates',
			counts: true,
			result: 'none',
			via: { evidence: 'r/browser-x', decision: 'verifies' },
			verifies: [],
		});
		// The check verifies its invariant; the showcase never does.
		expect(derived.invariants.find((i) => i.invariant === 'r#a')?.by).toEqual(['r/browser-x']);
	});

	it('a showcase whose check did not pass is an unverified showcase, naming the failed check', () => {
		const spec = evidence('browser-x', ['a'], { kind: 'browser-test', environments: ['browser'] });
		const showcase = evidence('showcase-x', [], {
			kind: 'showcase',
			path: '/x',
			verifiedBy: 'browser-x',
			environments: ['browser'],
		});
		const d = decision(deriveMaturity(input([spec, showcase], [ran(spec, 'failed')])), 'r/showcase-x');
		expect(d).toMatchObject({
			decision: 'unverified-showcase',
			counts: false,
			via: { evidence: 'r/browser-x', decision: 'failed' },
		});
	});

	it('a measurement or live check that passed demonstrates and verifies nothing', () => {
		const numbers = evidence('numbers', ['a'], {
			kind: 'measurement',
			claims: [{ claim: 'p95 < 200ms', scope: 'capability' }],
		});
		const derived = deriveMaturity(input([numbers], [ran(numbers)]));
		expect(decision(derived, 'r/numbers')).toMatchObject({ decision: 'demonstrates', verifies: [] });
		expect(derived.invariants.every((i) => i.status === 'unverified')).toBe(true);
	});

	it('every non-applicable decision is its health state, and never counts', () => {
		const cases: [string, LedgerObservation['result'] | null, Partial<MaturityInput>][] = [
			['failed', 'failed', {}],
			['incomplete', 'incomplete', {}],
			['expected-failure', 'expected-failure', {}],
			['skipped', 'skipped', {}],
			['unavailable', 'unavailable', {}],
			['not-run', null, {}],
			['missing-file', 'passed', { currentIdentity: () => ({ identity: 'x', missing: ['src/x.ts'] }) }],
			['stale', 'passed', { currentIdentity: () => ({ identity: 'changed', missing: [] }) }],
			['invalid-observation', null, { invalid: new Map([['r/c', ['bad']]]) }],
		];
		for (const [state, result, extra] of cases) {
			const c = evidence('c', ['a']);
			const d = decision(deriveMaturity(input([c], result ? [ran(c, result)] : [], extra)), 'r/c');
			expect(d?.decision, state).toBe(state);
			expect(d?.counts, state).toBe(false);
			expect(d?.verifies, state).toEqual([]);
		}
	});
});

describe('a showcase counts only through a check that counts', () => {
	it('a passing check with no scope leaves the showcase unverified, and says why', () => {
		const spec = evidence('browser-x', [], { kind: 'browser-test', environments: ['browser'] });
		const showcase = evidence('showcase-x', [], {
			kind: 'showcase',
			path: '/x',
			verifiedBy: 'browser-x',
			environments: ['browser'],
		});
		const derived = deriveMaturity(input([spec, showcase], [ran(spec)]));
		const decided = derived.evidence.find((entry) => entry.evidence === 'r/showcase-x');
		expect(decided).toMatchObject({ decision: 'unverified-showcase', counts: false, via: { decision: 'unscoped' } });
		expect(derived.health.find((f) => f.evidence === 'r/showcase-x')?.detail).toContain('declares no scope');
		expect(derived.maturity).toBe('implemented');
	});
});
