/**
 * Declaration checks that keep a registry from loading with evidence that could look more verified
 * than it is (POE Slice 6): combined groups of machine checks only, distinct members, runners only
 * on unit tests.
 */
import { describe, expect, it } from 'vitest';
import { checkEvidenceDeclarations, type EvidenceSubject } from './evidence-declaration.ts';
import type { RegEvidence } from './evidence-model.ts';

const why = 'the refusal status and the absent side effect together are the whole contract';
const check = (id: string, extra: Partial<RegEvidence> = {}): RegEvidence => ({
	id,
	kind: 'unit-test',
	path: `src/${id}.test.ts`,
	covers: [{ invariant: 'a', partial: 'one half of it only' }],
	environments: ['node'],
	...extra,
});
const subject = (evidence: RegEvidence[], members: string[]): EvidenceSubject => ({
	id: 'r',
	tier: 'deep',
	invariants: [{ key: 'a', text: 'Requests are refused before any work.', combined: { evidence: members, why } }],
	evidence,
	chain: [],
});

describe('combined groups', () => {
	it('accepts two distinct machine checks that cover the invariant', () => {
		expect(checkEvidenceDeclarations(subject([check('one'), check('two')], ['one', 'two']), 'r')).toEqual([]);
	});

	it('refuses a measurement, showcase or live-check member', () => {
		for (const kind of ['measurement', 'live-check'] as const) {
			const errors = checkEvidenceDeclarations(
				subject([check('one'), check('two', { kind, path: 'docs/x.md' })], ['one', 'two']),
				'r',
			);
			expect(errors.join('\n')).toContain('only machine checks');
		}
	});

	it('refuses a member named twice', () => {
		const errors = checkEvidenceDeclarations(subject([check('one'), check('two')], ['one', 'one']), 'r');
		expect(errors.join('\n')).toContain('named twice');
	});

	it('refuses a member that does not cover the invariant', () => {
		const errors = checkEvidenceDeclarations(
			subject([check('one'), check('two', { covers: [], note: 'unscoped: fixture' })], ['one', 'two']),
			'r',
		);
		expect(errors.join('\n')).toContain('does not cover a');
	});
});

describe('runners', () => {
	it('lets a unit test name the bun runner', () => {
		expect(
			checkEvidenceDeclarations(subject([check('one', { runner: 'bun' }), check('two')], ['one', 'two']), 'r'),
		).toEqual([]);
	});

	it('refuses a runner on any other kind', () => {
		const errors = checkEvidenceDeclarations(
			subject(
				[check('one'), check('two'), check('db', { kind: 'db-test', path: 'src/x.pglite.test.ts', runner: 'bun' })],
				['one', 'two'],
			),
			'r',
		);
		expect(errors.join('\n')).toContain('only a unit-test names a runner');
	});
});
