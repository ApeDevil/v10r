import { beforeEach, describe, expect, it, vi } from 'vitest';

const { updateDisplayName, updatePreferences } = vi.hoisted(() => ({
	updateDisplayName: vi.fn(),
	updatePreferences: vi.fn(),
}));
vi.mock('#lib/server/db/user/index.ts', () => ({ updateDisplayName }));
vi.mock('#lib/server/db/preferences/mutations.ts', () => ({ updatePreferences, getOrCreatePreferences: vi.fn() }));
vi.mock('#lib/server/privacy/index.ts', () => ({
	deleteUserData: vi.fn(),
	ErasureIncompleteError: class extends Error {},
}));
vi.mock('#lib/server/auth/step-up.ts', () => ({ requireStepUp: vi.fn() }));
vi.mock('#lib/server/store/avatar.ts', () => ({
	AVATAR_ERROR_MESSAGES: {},
	removeAvatar: vi.fn(),
	uploadAvatar: vi.fn(),
	validateAvatar: vi.fn(),
}));

const { actions } = await import('./+page.server.ts');
const setCookie = vi.fn();

const valid = {
	displayName: 'Ada',
	theme: 'dark',
	displayDensity: 'compact',
	sidebarWidth: '240',
	locale: 'en',
	timezone: 'Europe/Berlin',
	dateFormat: 'iso',
	reduceMotion: '',
};

async function save(fields: Record<string, string>) {
	const body = new FormData();
	for (const [name, value] of Object.entries(fields)) body.append(name, value);
	const action = actions.default as unknown as (event: object) => Promise<{
		status?: number;
		data?: { form: { data: Record<string, unknown>; errors: Record<string, string[]> } };
	}>;
	return action({
		request: new Request('http://localhost/account/settings', { method: 'POST', body }),
		locals: { user: { id: 'user', name: 'Before' } },
		cookies: { set: setCookie },
	});
}

beforeEach(() => vi.clearAllMocks());

describe('saving account settings', () => {
	it('writes a valid form', async () => {
		await save(valid);
		expect(updateDisplayName).toHaveBeenCalledExactlyOnceWith('user', 'Ada');
		expect(updatePreferences).toHaveBeenCalledOnce();
	});

	it.each([
		['a blank name', 'displayName', '   '],
		['an oversized name', 'displayName', 'x'.repeat(100_000)],
		['a name with U+0000', 'displayName', 'a\u0000b'],
		['an oversized time zone', 'timezone', 'x'.repeat(100_000)],
		['a time zone with U+0000', 'timezone', 'Europe/\u0000Berlin'],
		['a time zone nobody knows', 'timezone', 'Mars/Olympus_Mons'],
		['an unknown theme', 'theme', 'neon'],
		['a sidebar width that is not a number', 'sidebarWidth', 'wide'],
	])('refuses %s with an error on that field, keeps the rest of the form and writes nothing', async (_name, field, value) => {
		const result = await save({ ...valid, [field]: value });

		expect(result.status).toBe(400);
		expect(result.data?.form.errors).toHaveProperty(field);
		expect(Object.keys(result.data?.form.errors ?? {})).toEqual([field]);
		const untouched = field === 'displayName' ? 'dateFormat' : 'displayName';
		expect(result.data?.form.data[untouched]).toBe(valid[untouched]);
		expect(updateDisplayName).not.toHaveBeenCalled();
		expect(updatePreferences).not.toHaveBeenCalled();
		expect(setCookie).not.toHaveBeenCalled();
	});
});
