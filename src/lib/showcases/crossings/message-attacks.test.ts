import { describe, expect, it } from 'vitest';
import { agreeOnKey, createExchangePair, exposeKey, sealText, unsealText } from './browser-cryptography';
import { attackMessage, MESSAGE_ATTACKS, type MessageAttack, type MessageProtection } from './message-attacks';

const run = (attack: MessageAttack, protections: MessageProtection[] = []) =>
	attackMessage(attack, new Set(protections), 'See you at six');

const attacks = Object.keys(MESSAGE_ATTACKS) as MessageAttack[];

describe('attacks on a message', () => {
	it.each(attacks)('%s works without protection', async (attack) => {
		const { verdict, steps } = await run(attack);
		expect(verdict).toBe('worked');
		expect(steps.some(({ refused }) => refused)).toBe(false);
	});

	it.each(attacks)('%s fails with every protection on', async (attack) => {
		const { verdict, steps } = await run(attack, [...MESSAGE_ATTACKS[attack]]);
		expect(verdict).toBe('failed');
		expect(steps.some(({ refused }) => refused)).toBe(true);
	});

	it('delivers one pizza or two', async () => {
		expect((await run('send-again')).steps.at(-1)).toMatchObject({ event: 'orderAccepted', count: 2 });
		expect((await run('send-again', ['counted-once'])).steps.at(-1)).toMatchObject({ event: 'orderRefused', count: 1 });
	});

	it('lets a stolen pass that expires work at first', async () => {
		const { verdict, steps } = await run('steal-pass', ['pass-expires']);
		expect(verdict).toBe('limited');
		expect(steps.map(({ event }) => event)).toEqual([
			'passIssued',
			'passCopied',
			'passShownAtOnce',
			'welcome',
			'passShownNextDay',
			'expired',
		]);
	});

	it('stops a stolen pass at once when it is bound to a device', async () => {
		expect((await run('steal-pass', ['pass-bound'])).verdict).toBe('failed');
	});
});

describe('agreeing on a key in public', () => {
	it('gives both sides the same key, and a listener with a secret of their own another one', async () => {
		const [phone, site, listener] = await Promise.all([
			createExchangePair(),
			createExchangePair(),
			createExchangePair(),
		]);
		const phoneKey = await agreeOnKey(phone.secret, site.open);
		const siteKey = await agreeOnKey(site.secret, phone.open);
		expect(await exposeKey(phoneKey)).toEqual(await exposeKey(siteKey));
		const sealed = await sealText(phoneKey, 'See you at six');
		expect(await unsealText(siteKey, sealed)).toBe('See you at six');
		expect(await unsealText(await agreeOnKey(listener.secret, phone.open), sealed)).toBeNull();
	});
});
