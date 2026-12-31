import { describe, expect, it } from 'vitest';
import { type AccountHoldings, accountSetup } from './account-setup.ts';

const EMPTY: AccountHoldings = {
	passkeys: 0,
	recoveryCodesLeft: 0,
	channels: { push: 'none', telegram: 'none', discord: 'none' },
};
const stateOf = (id: string, holdings: Partial<AccountHoldings>) =>
	accountSetup({ ...EMPTY, ...holdings }).steps.find((step) => step.id === id)?.state;

describe('the account setup', () => {
	it.each([
		['passkey', { passkeys: 1 }],
		['recovery-codes', { recoveryCodesLeft: 1 }],
		['channel', { channels: { push: 'none', telegram: 'reached' } }],
	] as const)('has the %s step done while the account has it, and open again once it is gone', (id, held) => {
		expect(stateOf(id, held)).toBe('done');
		expect(stateOf(id, {})).toBe('open');
	});

	it('does not count a linked channel before a message was accepted', () => {
		expect(stateOf('channel', { channels: { telegram: 'waiting' } })).toBe('waiting');
		expect(stateOf('channel', { channels: { telegram: 'refused', discord: 'waiting' } })).toBe('failed');
	});

	it('counts one channel that works while another refuses', () => {
		expect(stateOf('channel', { channels: { telegram: 'refused', push: 'reached' } })).toBe('done');
	});

	it('is complete with all three, whatever the order', () => {
		const setup = accountSetup({ passkeys: 2, recoveryCodesLeft: 4, channels: { discord: 'reached' } });
		expect(setup).toMatchObject({ done: 3, total: 3, complete: true });
	});

	it('leaves out what the site does not offer', () => {
		const setup = accountSetup({ passkeys: null, recoveryCodesLeft: 1, channels: {} });
		expect(setup).toEqual({ steps: [{ id: 'recovery-codes', state: 'done' }], done: 1, total: 1, complete: true });
	});
});
