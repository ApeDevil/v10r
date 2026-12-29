import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { castAgeVoteSchema } from './age.ts';
import { tribeCountsQuerySchema } from './discussion.ts';
import { rateSeedSchema } from './rating.ts';
import { decideReportSchema, fileTribeReportSchema } from './reporting.ts';
import { tribeSeedSchema } from './seed.ts';

const seed = { type: 'pattern', id: 'comments' };
const post = { kind: 'post', postId: 'tpo_a8f3e1b2c4d9' };
const accepts = (schema: v.GenericSchema, input: unknown) => v.safeParse(schema, input).success;

describe('what the tribe actions accept', () => {
	it.each([
		[{ type: 'Pattern', id: 'x' }],
		[{ type: 'pattern', id: '' }],
		[{ type: 'pattern', id: 'a b' }],
		[{ type: 'pattern', id: 'x'.repeat(201) }],
	])('refuses the seed %o', (input) => {
		expect(accepts(tribeSeedSchema, input)).toBe(false);
		expect(accepts(tribeSeedSchema, seed)).toBe(true);
	});

	it('takes whole stars from one to five', () => {
		expect([0, 1, 2.5, 5, 6].map((stars) => accepts(rateSeedSchema, { seed, stars }))).toEqual([
			false,
			true,
			false,
			true,
			false,
		]);
	});

	it('takes only votes that restrict someone', () => {
		expect([0, 6, 17, 18].map((ageLevel) => accepts(castAgeVoteSchema, { seed, ageLevel }))).toEqual([
			false,
			true,
			false,
			true,
		]);
	});

	it('bounds how many counts one request reads', () => {
		const ids = (length: number) => ({ seedType: 'pattern', seedIds: Array.from({ length }, (_, n) => `seed-${n}`) });
		expect([0, 1, 50, 51].map((length) => accepts(tribeCountsQuerySchema, ids(length)))).toEqual([
			false,
			true,
			true,
			false,
		]);
	});

	it('names exactly one target per report', () => {
		const report = { seed, reason: 'spam' };
		expect(accepts(fileTribeReportSchema, { ...report, target: post })).toBe(true);
		expect(accepts(fileTribeReportSchema, { ...report, target: { kind: 'seed' } })).toBe(true);
		expect(accepts(fileTribeReportSchema, { ...report, target: { kind: 'post' } })).toBe(false);
	});

	it('asks a decision for its explanation, and a hide for its reason', () => {
		const decision = { seed, target: post, explanation: 'Advertising' };
		expect(accepts(decideReportSchema, { ...decision, type: 'hide' })).toBe(false);
		expect(accepts(decideReportSchema, { ...decision, type: 'hide', reason: 'spam' })).toBe(true);
		expect(accepts(decideReportSchema, { ...decision, type: 'restore', explanation: '' })).toBe(false);
		expect(accepts(decideReportSchema, { ...decision, type: 'restore', target: { kind: 'seed' } })).toBe(false);
	});
});
