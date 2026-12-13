import { describe, expect, it, vi } from 'vitest';

const announcements = vi.hoisted(() => vi.fn(async () => []));
vi.mock('#lib/server/admin/index.ts', () => ({ getActiveAnnouncements: announcements }));

import { readAccountShell } from './account-shell.ts';

describe('readAccountShell', () => {
	it('is anonymous without a valid session, and reads nothing for it', async () => {
		const shell = await readAccountShell({ user: null, session: null }, 'en');
		expect(shell).toEqual({ session: null, isAdmin: false, announcements: [] });
		expect(announcements).not.toHaveBeenCalled();
	});

	it('names only what the shell shows of the account', async () => {
		const expiresAt = new Date('2026-12-20T00:00:00Z');
		const user = { id: 'u1', email: 'a@example.com', name: 'A', image: undefined, banned: false, role: 'user' };
		const shell = await readAccountShell(
			{ user, session: { expiresAt, token: 'secret' } } as unknown as Pick<App.Locals, 'user' | 'session'>,
			'de',
		);
		expect(shell.session).toEqual({ expiresAt, user: { id: 'u1', email: 'a@example.com', name: 'A', image: null } });
		expect(JSON.stringify(shell)).not.toContain('secret');
		expect(announcements).toHaveBeenCalledWith('u1');
	});
});
