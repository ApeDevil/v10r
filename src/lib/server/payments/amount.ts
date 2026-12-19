import type { PaymentAmount, PaymentCurrency, ReportedAmount } from './contract';

export const CONTRIBUTION_CURRENCY: PaymentCurrency = 'eur';
export const CONTRIBUTION_MIN_CENTS = 100;
export const CONTRIBUTION_MAX_CENTS = 10_000;
export const CONTRIBUTION_PRESET_CENTS = 1_000;

export type AmountRefusal = 'not_integer_cents' | 'below_minimum' | 'above_maximum' | 'unsupported_currency';

export type ContributionAmount = { ok: true; amount: PaymentAmount } | { ok: false; refusal: AmountRefusal };

const DIGITS = /^[0-9]{1,9}$/;

function integerCents(input: unknown): number | null {
	if (typeof input === 'number') return Number.isSafeInteger(input) ? input : null;
	if (typeof input === 'string' && DIGITS.test(input)) return Number(input);
	return null;
}

export function parseContributionAmount(cents: unknown, currency: unknown = CONTRIBUTION_CURRENCY): ContributionAmount {
	if (currency !== CONTRIBUTION_CURRENCY) return { ok: false, refusal: 'unsupported_currency' };
	const value = integerCents(cents);
	if (value === null) return { ok: false, refusal: 'not_integer_cents' };
	if (value < CONTRIBUTION_MIN_CENTS) return { ok: false, refusal: 'below_minimum' };
	if (value > CONTRIBUTION_MAX_CENTS) return { ok: false, refusal: 'above_maximum' };
	return { ok: true, amount: { cents: value, currency: CONTRIBUTION_CURRENCY } };
}

export function sameAmount(a: ReportedAmount, b: PaymentAmount): boolean {
	return a.cents === b.cents && a.currency === b.currency;
}
