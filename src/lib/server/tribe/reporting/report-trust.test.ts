import { describe, expect, it } from 'vitest';
import { reasonToHide, reportWeight, type TrustedReport } from './report-trust.ts';

const report = (overrides: Partial<TrustedReport> = {}): TrustedReport => ({
	reason: 'spam',
	upheld: 0,
	dismissed: 0,
	...overrides,
});
const reports = (amount: number, overrides?: Partial<TrustedReport>) =>
	Array.from({ length: amount }, () => report(overrides));

describe('what one report weighs', () => {
	it('doubles after three upheld reports and drops to nothing when dismissals outweigh them', () => {
		expect(reportWeight({ upheld: 0, dismissed: 0 })).toBe(1);
		expect(reportWeight({ upheld: 2, dismissed: 0 })).toBe(1);
		expect(reportWeight({ upheld: 3, dismissed: 0 })).toBe(2);
		expect(reportWeight({ upheld: 0, dismissed: 2 })).toBe(1);
		expect(reportWeight({ upheld: 0, dismissed: 3 })).toBe(0);
		expect(reportWeight({ upheld: 3, dismissed: 6 })).toBe(0);
	});
});

describe('when reports hide something', () => {
	it('takes three members, or two of whom one has a good record', () => {
		expect(reasonToHide(reports(2))).toBeNull();
		expect(reasonToHide(reports(3))).toBe('spam');
		expect(reasonToHide([report(), report({ upheld: 3 })])).toBe('spam');
	});

	it('never lets one person hide something alone', () => {
		expect(reasonToHide([report({ upheld: 500 })])).toBeNull();
	});

	it('ignores people whose reports are usually dismissed', () => {
		expect(reasonToHide(reports(20, { dismissed: 3 }))).toBeNull();
	});

	it('names the reason most of the weight stands behind, and the graver one in a tie', () => {
		expect(reasonToHide([report({ reason: 'harassment' }), ...reports(2)])).toBe('spam');
		expect(reasonToHide([...reports(2), ...reports(2, { reason: 'harassment' })])).toBe('harassment');
	});
});
