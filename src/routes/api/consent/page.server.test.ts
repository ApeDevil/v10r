import { beforeEach, describe, expect, it, vi } from 'vitest';

const { recordConsentEvent } = vi.hoisted(() => ({ recordConsentEvent: vi.fn(async () => {}) }));
vi.mock('#lib/server/db/analytics/consent-mutations.ts', () => ({ recordConsentEvent }));
vi.mock('#lib/server/platform/index.ts', () => ({
	deferAfterResponse: (_label: string, work: () => Promise<unknown>) => void work(),
}));

import { CONSENT_COOKIE, SESSION_COOKIE } from '#lib/server/analytics/config.ts';
import { actions } from './+page.server';

function choose(fields: Record<string, string>, held: Record<string, string> = {}) {
	const jar = new Map(Object.entries(held));
	const body = new FormData();
	for (const [name, value] of Object.entries(fields)) body.set(name, value);
	const event = {
		request: new Request('https://v10r.dev/api/consent?/set', { method: 'POST', body }),
		cookies: {
			get: (name: string) => jar.get(name),
			set: (name: string, value: string) => void jar.set(name, value),
			delete: (name: string) => void jar.delete(name),
		},
		locals: { clientIp: '203.0.113.7' },
		getClientAddress: () => '203.0.113.7',
	};
	return { jar, done: actions.set?.(event as never) };
}

beforeEach(() => {
	recordConsentEvent.mockClear();
});

describe('recording a consent choice', () => {
	it('records the first choice as a grant, though the browser already sends the new cookie', async () => {
		await choose({ tier: 'analytics', previous: '' }, { [CONSENT_COOKIE]: 'analytics' }).done;
		expect(recordConsentEvent).toHaveBeenCalledWith({ action: 'grant', tierBefore: null, tierAfter: 'analytics' });
	});

	it('records a withdrawal as a change to the lower tier and removes the analytics session cookie', async () => {
		const { jar, done } = choose(
			{ tier: 'necessary', previous: 'analytics' },
			{ [CONSENT_COOKIE]: 'necessary', [SESSION_COOKIE]: 's_0123456789abcdef' },
		);
		await done;
		expect(recordConsentEvent).toHaveBeenCalledWith({
			action: 'change',
			tierBefore: 'analytics',
			tierAfter: 'necessary',
		});
		expect(jar.has(SESSION_COOKIE)).toBe(false);
		expect(jar.get(CONSENT_COOKIE)).toBe('necessary');
	});

	it('reads the previous tier from the cookie when the form was sent without a script', async () => {
		await choose({ tier: 'necessary' }, { [CONSENT_COOKIE]: 'analytics' }).done;
		expect(recordConsentEvent).toHaveBeenCalledWith(expect.objectContaining({ tierBefore: 'analytics' }));
	});

	it('never turns an unknown tier into consent', async () => {
		const { jar, done } = choose({ tier: 'full', previous: '' });
		await done;
		expect(jar.get(CONSENT_COOKIE)).toBe('necessary');
		expect(recordConsentEvent).toHaveBeenCalledWith(expect.objectContaining({ tierAfter: 'necessary' }));
	});
});
