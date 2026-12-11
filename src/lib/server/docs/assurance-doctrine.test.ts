import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ASSURANCE_SOURCE, FORMAL_VERIFICATION_SOURCE, readAssuranceDoctrine } from './assurance-doctrine';

const assurance = readFileSync(ASSURANCE_SOURCE, 'utf8');
const formal = readFileSync(FORMAL_VERIFICATION_SOURCE, 'utf8');
const doctrine = readAssuranceDoctrine(assurance, formal);
const COMMAND = /^bun run [a-z:-]+$/;

describe('readAssuranceDoctrine', () => {
	it('reads the five distinctions, the credos and the risk reading from the canonical pages', () => {
		expect(doctrine.credo).toMatch(/^Say what is claimed\. .*does not cover\.$/);
		expect(doctrine.terms.map((row) => row.term)).toEqual([
			'testing',
			'verification',
			'validation',
			'formal verification',
			'evidence',
		]);
		expect(doctrine.risk.credo).toMatch(/^Read the risk first\. .*cheaper one\.$/);
		expect(doctrine.risk.factors.map((row) => row.factor)).toEqual([
			'Consequence',
			'Likelihood and exposure',
			'Uncertainty',
			'Reversibility',
			'Detectability',
			'Blast radius',
			'Cost of assurance',
		]);
		expect(doctrine.risk.ladder.at(-2)?.rung).toBe('Mathematical proof');
		expect(doctrine.risk.guide.map((step) => step.lead)).toContain('Keep every mandatory check.');
		expect(doctrine.formal.parts.map((row) => row.part)).toEqual([
			'Specification',
			'Proof',
			'Implementation linkage',
			'Trusted assumptions',
			'Empirical validation',
		]);
	});

	it('labels evidence of both questions and names only what the repository holds', () => {
		const questions = new Set(doctrine.evidence.map((row) => row.question));
		expect(questions).toEqual(new Set(['verification', 'validation', 'both']));
		for (const { heldBy } of doctrine.evidence) {
			if (COMMAND.test(heldBy)) {
				const script = heldBy.replace('bun run ', '');
				expect(JSON.parse(readFileSync('package.json', 'utf8')).scripts[script], heldBy).toBeTruthy();
			} else expect(existsSync(heldBy), heldBy).toBe(true);
		}
	});

	it('keeps the invariant example around its evidence table', () => {
		expect(doctrine.invariant.prose.length).toBeGreaterThanOrEqual(3);
		expect(doctrine.invariant.evidence.map((row) => row.evidence)).toContain('A proof over a model');
		expect(doctrine.invariant.verdict.join(' ')).toMatch(/least costly sufficient evidence/);
	});

	it('claims no proof pipeline in this repository', () => {
		expect(doctrine.formal.lean.join(' ')).toMatch(/installs no prover and claims no proof/);
	});

	it('throws when a section no longer reads, instead of drawing a page that disagrees with its source', () => {
		expect(() => readAssuranceDoctrine(assurance.replace('## Decision guide', '## Guide'), formal)).toThrow(
			/Decision guide/,
		);
		expect(() => readAssuranceDoctrine(assurance.replace('| both |', '| either |'), formal)).toThrow(/either/);
		expect(() => readAssuranceDoctrine(assurance, formal.replace('## When not', '## Never'))).toThrow(/When not/);
	});
});
