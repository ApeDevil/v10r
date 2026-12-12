import { describe, expect, it } from 'vitest';
import { resolveCaller } from './caller';

const BROWSER = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const GOOGLEBOT = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
const CHATGPT_USER =
	'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot';
const ADDRESS = 'ip:203.0.113.7';

const user = { id: 'user-a' };
const session = { userId: 'user-a' };

describe('resolveCaller', () => {
	it('makes a browser without a session a public caller', () => {
		expect(resolveCaller({ user: null, session: null, userAgent: BROWSER, addressKey: ADDRESS })).toEqual({
			callerClass: 'public',
			accountId: null,
			addressKey: ADDRESS,
		});
	});

	it('makes a validated session a registered caller with its account', () => {
		expect(resolveCaller({ user, session, userAgent: BROWSER, addressKey: ADDRESS })).toMatchObject({
			callerClass: 'registered',
			accountId: 'user-a',
		});
	});

	it('makes a self-declared crawler without an account a crawler', () => {
		expect(resolveCaller({ user: null, session: null, userAgent: GOOGLEBOT, addressKey: ADDRESS }).callerClass).toBe(
			'crawler',
		);
	});

	it('lets a user-driven agent share the public allowance', () => {
		expect(resolveCaller({ user: null, session: null, userAgent: CHATGPT_USER, addressKey: ADDRESS }).callerClass).toBe(
			'public',
		);
	});

	it('lets an account sign in from any client: the account decides, not the user agent', () => {
		expect(resolveCaller({ user, session, userAgent: GOOGLEBOT, addressKey: ADDRESS }).callerClass).toBe('registered');
	});

	describe('invalid identity falls back to public', () => {
		it('a user without a session', () => {
			expect(resolveCaller({ user, session: null, userAgent: BROWSER, addressKey: ADDRESS })).toMatchObject({
				callerClass: 'public',
				accountId: null,
			});
		});

		it('a session that names another user', () => {
			expect(
				resolveCaller({ user, session: { userId: 'user-b' }, userAgent: BROWSER, addressKey: ADDRESS }),
			).toMatchObject({ callerClass: 'public', accountId: null });
		});

		it('an empty user agent', () => {
			expect(resolveCaller({ user: null, session: null, userAgent: '', addressKey: ADDRESS }).callerClass).toBe(
				'public',
			);
		});
	});

	it('suspends a banned account instead of granting it the registered allowance', () => {
		expect(
			resolveCaller({ user: { id: 'user-a', banned: true }, session, userAgent: BROWSER, addressKey: ADDRESS }),
		).toMatchObject({ callerClass: 'suspended', accountId: 'user-a' });
	});
});
