/**
 * The Domain Lexicon's fresh blind holdout (`lexicon-holdout.json`, LE-1 #98) is frozen: written by an
 * evaluator who saw only the public pattern pages and record titles, committed before any lexicon
 * vocabulary, and never edited to fit a result. This test fails if a byte of it changes. Its design:
 * `docs/blueprint/architecture/domain-lexicon/evaluation.md` §2.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const FROZEN_SHA256 = 'affc000c4171b3aaea69fc8c2e4b6ba00c7bc866ed8dd8dfa3e6f116327fe18d';
const bytes = readFileSync(new URL('./lexicon-holdout.json', import.meta.url));

describe('lexicon holdout', () => {
	it('is byte-identical to the frozen set', () => {
		expect(createHash('sha256').update(bytes).digest('hex')).toBe(FROZEN_SHA256);
	});

	it('keeps the designed strata', () => {
		const { requests } = JSON.parse(bytes.toString('utf8')) as { requests: { stratum: string }[] };
		const count = (stratum: string) => requests.filter((request) => request.stratum === stratum).length;
		expect(requests).toHaveLength(60);
		expect([
			count('english-paraphrase'),
			count('compact'),
			count('german'),
			count('russian'),
			count('ambiguous'),
			count('unknown'),
		]).toEqual([18, 8, 10, 10, 7, 7]);
	});
});
