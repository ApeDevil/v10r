import { describe, expect, it } from 'vitest';
import { accountSetup } from '#lib/account-setup/account-setup.ts';
import { newPretendAccount, type PretendMove, possibleMishaps, pretend, pretendMessage } from './pretend-account.ts';

const accountAfter = (...moves: PretendMove[]) => moves.reduce(pretend, newPretendAccount());
const doneAfter = (...moves: PretendMove[]) => accountSetup(accountAfter(...moves).holdings).done;

describe('the pretend account', () => {
	it('finishes all three steps and loses each again', () => {
		const finished = ['add-passkey', 'create-codes', 'start-bot', 'check-bot'] as const;
		expect(doneAfter(...finished)).toBe(3);
		expect(doneAfter(...finished, 'lose-passkey')).toBe(2);
		expect(doneAfter(...finished, 'lose-passkey', 'use-up-codes', 'block-bot')).toBe(0);
	});

	it('links Telegram only after Start was pressed there', () => {
		expect(accountAfter('check-bot').holdings.channels.telegram).toBe('none');
	});

	it('refuses a Discord message without a shared server, and accepts it after joining', () => {
		const refused = accountAfter('link-discord');
		expect(refused).toMatchObject({ holdings: { channels: { discord: 'refused' } }, arrivedOn: null });
		expect(pretendMessage(pretend(refused, 'join-discord'), 'discord').arrivedOn).toBe('discord');
	});

	it('reaches an unblocked bot only with another message', () => {
		const unblocked = accountAfter('start-bot', 'check-bot', 'block-bot', 'unblock-bot');
		expect(unblocked.holdings.channels.telegram).toBe('refused');
		expect(pretendMessage(unblocked, 'telegram').holdings.channels.telegram).toBe('reached');
	});

	it('offers only mishaps that can happen', () => {
		expect(possibleMishaps(newPretendAccount())).toEqual([]);
		expect(possibleMishaps(accountAfter('add-passkey', 'start-bot', 'check-bot'))).toEqual([
			'lose-passkey',
			'block-bot',
		]);
	});
});
