import { describe, expect, it } from 'vitest';
import { CONTRIBUTION_MAX_CENTS, CONTRIBUTION_MIN_CENTS, parseContributionAmount } from './amount';

describe('parseContributionAmount', () => {
	it('accepts EUR integer cents within the bounds, from a number or a form string', () => {
		expect(parseContributionAmount(1000)).toEqual({ ok: true, amount: { cents: 1000, currency: 'eur' } });
		expect(parseContributionAmount('1000', 'eur')).toEqual({ ok: true, amount: { cents: 1000, currency: 'eur' } });
		expect(parseContributionAmount(CONTRIBUTION_MIN_CENTS).ok).toBe(true);
		expect(parseContributionAmount(CONTRIBUTION_MAX_CENTS).ok).toBe(true);
	});

	it.each([
		[10.5, 'not_integer_cents'],
		['10.00', 'not_integer_cents'],
		['1e3', 'not_integer_cents'],
		[' 1000', 'not_integer_cents'],
		['-500', 'not_integer_cents'],
		[Number.NaN, 'not_integer_cents'],
		[Number.POSITIVE_INFINITY, 'not_integer_cents'],
		[2 ** 53, 'not_integer_cents'],
		[null, 'not_integer_cents'],
		[{ cents: 1000 }, 'not_integer_cents'],
		[-1000, 'below_minimum'],
		[0, 'below_minimum'],
		[CONTRIBUTION_MIN_CENTS - 1, 'below_minimum'],
		[CONTRIBUTION_MAX_CENTS + 1, 'above_maximum'],
		['999999999', 'above_maximum'],
	])('refuses %s as %s', (cents, refusal) => {
		expect(parseContributionAmount(cents)).toEqual({ ok: false, refusal });
	});

	it.each(['usd', 'EUR', '', null])('refuses the currency %s', (currency) => {
		expect(parseContributionAmount(1000, currency)).toEqual({ ok: false, refusal: 'unsupported_currency' });
	});
});
