import { describe, expect, it, vi } from 'vitest';
import {
	decisionOutcome,
	deviceSignInCall,
	fillSignInCopy,
	isCompleteSignInCode,
	redemptionOutcome,
	signInCodeFromFragment,
	typedSignInCode,
} from './device-sign-in-client.ts';
import { requesterDevice } from './requester-device.ts';

describe('typing a sign-in code without a camera', () => {
	it('keeps only code letters, uppercases them and inserts the dash', () => {
		expect(typedSignInCode('bcdf ghjk')).toBe('BCDF-GHJK');
		expect(typedSignInCode('BCDF-GHJK-ZZ')).toBe('BCDF-GHJK');
		expect(typedSignInCode('bc1d')).toBe('BCD');
		expect(isCompleteSignInCode('BCDF-GHJ')).toBe(false);
		expect(isCompleteSignInCode('BCDF-GHJK')).toBe(true);
	});

	it('reads a scanned code from the approval address fragment only when it is whole', () => {
		expect(signInCodeFromFragment('#code=BCDF-GHJK')).toBe('BCDF-GHJK');
		expect(signInCodeFromFragment('#code=bcdfghjk')).toBe('BCDF-GHJK');
		expect(signInCodeFromFragment('#code=BCD')).toBeNull();
		expect(signInCodeFromFragment('')).toBeNull();
	});
});

describe('what the screens do with each answer', () => {
	it('redemption: 200 signs in, 503 or a network loss may retry, 410/404/409 start over, 403 is refused', () => {
		expect(redemptionOutcome({ ok: true, data: null })).toBe('signed-in');
		expect(redemptionOutcome({ ok: false, status: 503, code: 'sign_in_failed' })).toBe('retry');
		expect(redemptionOutcome({ ok: false, status: 0, code: 'network' })).toBe('retry');
		expect(redemptionOutcome({ ok: false, status: 410, code: 'request_unavailable' })).toBe('start-over');
		expect(redemptionOutcome({ ok: false, status: 409, code: 'already_signed_in' })).toBe('start-over');
		expect(redemptionOutcome({ ok: false, status: 403, code: 'sign_in_refused' })).toBe('refused');
	});

	it('decision: fresh verification, the daily cap and a vanished request are told apart', () => {
		expect(decisionOutcome({ ok: true, data: { stage: 'approved' } })).toBe('approved');
		expect(decisionOutcome({ ok: true, data: { stage: 'denied' } })).toBe('denied');
		expect(decisionOutcome({ ok: false, status: 403, code: 'fresh_verification_required' })).toBe('verify-again');
		expect(decisionOutcome({ ok: false, status: 429, code: 'daily_limit' })).toBe('daily-limit');
		expect(decisionOutcome({ ok: false, status: 404, code: 'request_unavailable' })).toBe('gone');
		expect(decisionOutcome({ ok: false, status: 500, code: 'unknown' })).toBe('failed');
	});

	it('calls the device sign-in API same-origin, as JSON, and maps failures to their code', async () => {
		const send = vi.fn(async () => Response.json({ error: { code: 'busy' } }, { status: 503 }));
		expect(await deviceSignInCall('', 'POST', { a: 1 }, send)).toEqual({ ok: false, status: 503, code: 'busy' });
		expect(send).toHaveBeenCalledWith(
			'/api/device-sign-in',
			expect.objectContaining({ method: 'POST', credentials: 'same-origin', body: '{"a":1}' }),
		);
		const lost = vi.fn(async () => {
			throw new TypeError('offline');
		});
		expect(await deviceSignInCall('', 'GET', undefined, lost)).toEqual({ ok: false, status: 0, code: 'network' });
	});

	it('fills placeholders the server left in resolved copy', () => {
		expect(fillSignInCopy('Sign in as {name}', { name: 'Maki' })).toBe('Sign in as Maki');
		expect(fillSignInCopy('{missing}', {})).toBe('{missing}');
	});
});

describe('naming the requesting device for the approver', () => {
	it.each([
		['Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0', 'Firefox', 'Linux'],
		[
			'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/141.0 Mobile Safari/537.36',
			'Chrome',
			'Android',
		],
		[
			'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/141.0 Safari/537.36 Edg/141.0',
			'Edge',
			'Windows',
		],
		[
			'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile Safari/604.1',
			'Safari',
			'iPhone',
		],
	])('%s', (userAgent, browser, system) => {
		expect(requesterDevice(userAgent)).toEqual({ browser, system });
	});

	it('an unknown agent names nothing rather than guessing', () => {
		expect(requesterDevice('curl/8.0')).toEqual({ browser: null, system: null });
	});
});
