import { afterEach, describe, expect, it, vi } from 'vitest';
import { logBlocked } from './audit';
import { allowed, denied } from './decision';

const context = { route: '/api/auth/sign-in/magic-link', clientIp: '203.0.113.7' };

afterEach(() => {
	vi.restoreAllMocks();
});

describe('logBlocked', () => {
	it.each(['altcha', 'honeypot', 'rate-limit'] as const)('writes one parseable line for a %s denial', (layer) => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		logBlocked(denied(layer, 'line\n"break"', 429), context);
		expect(warn).toHaveBeenCalledTimes(1);
		const line = String(warn.mock.calls[0]?.[0]);
		expect(line).not.toContain('\n');
		expect(JSON.parse(line)).toEqual({
			event: 'abuse_blocked',
			layer,
			reason: 'line\n"break"',
			status: 429,
			...context,
		});
	});

	it('writes nothing for an allowed request', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		logBlocked(allowed, context);
		expect(warn).not.toHaveBeenCalled();
	});
});
