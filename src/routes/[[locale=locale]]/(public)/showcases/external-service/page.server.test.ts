import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/env', () => ({ building: false, dev: false }));

const wake = vi.hoisted(() => ({
	tryEnter: vi.fn(),
	leave: vi.fn(async () => {}),
}));

vi.mock('#lib/server/http/rate-limit.ts', () => ({
	createLimiter: () => ({ limit: async () => ({ success: true, reset: 0 }) }),
}));
vi.mock('#lib/server/http/shared-in-flight-limit.ts', () => ({
	createSharedInFlightLimit: () => ({ tryEnter: wake.tryEnter }),
}));
vi.mock('#lib/server/showcases/external-service/index.ts', async (importOriginal) => ({
	...(await importOriginal<typeof import('#lib/server/showcases/external-service/index.ts')>()),
	readServiceTargets: () => ({ local: { setup: 'configured' }, hosted: { setup: 'configured' } }),
	checkTarget: vi.fn(async () => ({ live: null, status: null })),
}));

import { checkTarget } from '#lib/server/showcases/external-service/index.ts';
import { actions } from './+page.server.ts';

function event(patience: 'wake' | 'normal') {
	const form = new FormData();
	form.set('target', 'local');
	form.set('patience', patience);
	form.set('bookmark', '');
	form.set('renderedAt', String(Date.now() - 60_000));
	return {
		request: new Request('http://localhost/showcases/external-service?/check', { method: 'POST', body: form }),
		getClientAddress: () => '203.0.113.7',
		locals: { deadline: { child: () => ({}) }, timing: { record: () => {} } },
	} as unknown as Parameters<typeof actions.check>[0];
}

describe('check action: the wake check holds a shared in-flight lease', () => {
	it('refuses a wake check the shared limit refuses, before any outbound call', async () => {
		wake.tryEnter.mockResolvedValueOnce({ admitted: false, reason: 'unavailable', retryAfterMs: 60_000 });
		vi.mocked(checkTarget).mockClear();
		const result = (await actions.check(event('wake'))) as { status: number; data: { rejected: string } };
		expect(result.status).toBe(503);
		expect(result.data.rejected).toBe('wake_unavailable');
		expect(checkTarget).not.toHaveBeenCalled();
	});

	it('still runs an ordinary check without asking the shared limit', async () => {
		wake.tryEnter.mockClear();
		const result = (await actions.check(event('normal'))) as { kind: string };
		expect(result.kind).toBe('check');
		expect(wake.tryEnter).not.toHaveBeenCalled();
	});

	it('leaves the lease once the wake check ends, even when it fails', async () => {
		wake.tryEnter.mockResolvedValue({ admitted: true, leave: wake.leave });
		wake.leave.mockClear();
		expect(((await actions.check(event('wake'))) as { kind: string }).kind).toBe('check');
		vi.mocked(checkTarget).mockRejectedValueOnce(new Error('socket'));
		await expect(actions.check(event('wake'))).rejects.toThrow('socket');
		expect(wake.leave).toHaveBeenCalledTimes(2);
	});
});
