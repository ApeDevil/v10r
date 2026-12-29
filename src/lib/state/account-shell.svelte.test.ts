import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The account shell of a page served as a file: an anonymous reader never asks the server, a
 * browser that remembers a sign-in asks once per document, and nothing is kept on the server.
 */
const runsIn = vi.hoisted(() => ({ browser: true, data: { staticDelivery: true } as Record<string, unknown> }));
vi.mock('$app/env', () => ({
	get browser() {
		return runsIn.browser;
	},
}));
vi.mock('$app/navigation', () => ({ refreshAll: vi.fn(async () => {}) }));
vi.mock('$app/state', () => ({
	page: {
		get data() {
			return runsIn.data;
		},
	},
}));

const SIGNED_IN = 'v10r:signed-in-until';
const PENDING = 'v10r:auth-pending';
const HOUR = 3_600_000;
const signedIn = (expiresAt = new Date(Date.now() + HOUR)) => ({
	session: {
		expiresAt,
		user: { id: 'u1', email: 'a@example.com', name: 'A', image: null },
		transcriptionOffered: false,
	},
	isAdmin: false,
	announcements: [],
});
const anonymous = { session: null, isAdmin: false, announcements: [] };
const file = (locale = 'en') => ({ ...anonymous, staticDelivery: true, locale });
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

let storage: Map<string, string>;
let fetchMock: ReturnType<typeof vi.fn>;

async function load() {
	vi.resetModules();
	return import('./account-shell.svelte.ts');
}

beforeEach(() => {
	runsIn.browser = true;
	runsIn.data = { staticDelivery: true };
	storage = new Map();
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => storage.get(key) ?? null,
		setItem: (key: string, value: string) => storage.set(key, value),
		removeItem: (key: string) => storage.delete(key),
	});
	fetchMock = vi.fn(async () => Response.json({ data: signedIn() }));
	vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

describe('account shell', () => {
	it('an anonymous reader of a file asks nothing and sees the anonymous shell', async () => {
		const shell = await load();
		shell.followAccountShell(file());
		await settled();
		expect(fetchMock).not.toHaveBeenCalled();
		expect(shell.accountShellOf(file())).toEqual(anonymous);
	});

	it('a rendered page names the account, and the files after it show it without a request', async () => {
		const shell = await load();
		const account = signedIn();
		expect(shell.accountShellOf({ ...account, staticDelivery: false })).toMatchObject(account);
		shell.followAccountShell({ ...account, staticDelivery: false });
		shell.followAccountShell(file());
		await settled();
		expect(fetchMock).not.toHaveBeenCalled();
		expect(shell.accountShellOf(file()).session?.user.id).toBe('u1');
		expect(Number(storage.get(SIGNED_IN))).toBe(account.session.expiresAt.getTime());
	});

	it('a signed-in page reached from a file, with no sign-in remembered, shows and remembers its account', async () => {
		const shell = await load();
		shell.followAccountShell(file());
		const account = signedIn();
		const reached = { ...file(), ...account, staticDelivery: false };
		expect(shell.accountShellOf(reached).session?.user.id).toBe('u1');
		shell.followAccountShell(reached);
		await settled();
		expect(fetchMock).not.toHaveBeenCalled();
		expect(shell.accountShellOf(file()).session?.user.id).toBe('u1');
		expect(Number(storage.get(SIGNED_IN))).toBe(account.session.expiresAt.getTime());
	});

	it('a document that starts on a file asks once when a sign-in is remembered', async () => {
		storage.set(SIGNED_IN, String(Date.now() + HOUR));
		const shell = await load();
		shell.followAccountShell(file('de'));
		shell.followAccountShell(file('de'));
		await settled();
		shell.followAccountShell(file('de'));
		await settled();
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(fetchMock.mock.calls[0][0]).toBe('/api/account/shell?locale=de');
		expect(shell.accountShellOf(file()).session?.user.id).toBe('u1');
	});

	it('a sign-in past its remembered expiry is still asked for, since the server slides it forward', async () => {
		storage.set(SIGNED_IN, String(Date.now() - 1));
		const later = new Date(Date.now() + 6 * 24 * HOUR);
		fetchMock.mockResolvedValueOnce(Response.json({ data: signedIn(later) }));
		const shell = await load();
		shell.followAccountShell(file());
		await settled();
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(shell.accountShellOf(file()).session?.user.id).toBe('u1');
		expect(storage.get(SIGNED_IN)).toBe(String(later.getTime()));
	});

	it('a lapsed sign-in costs one request: the 401 forgets it and later files ask nothing', async () => {
		storage.set(SIGNED_IN, String(Date.now() - 1));
		fetchMock.mockResolvedValueOnce(Response.json({ error: { code: 'unauthorized' } }, { status: 401 }));
		let shell = await load();
		shell.followAccountShell(file());
		await settled();
		expect(shell.accountShellOf(file())).toEqual(anonymous);
		shell = await load();
		shell.followAccountShell(file());
		await settled();
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	it('a cookie the server does not accept leaves the anonymous shell and forgets the sign-in', async () => {
		storage.set(SIGNED_IN, String(Date.now() + HOUR));
		fetchMock.mockResolvedValueOnce(Response.json({ error: { code: 'unauthorized' } }, { status: 401 }));
		const shell = await load();
		shell.followAccountShell(file());
		await settled();
		expect(shell.accountShellOf(file())).toEqual(anonymous);
		expect(storage.has(SIGNED_IN)).toBe(false);
	});

	it('a failed request keeps the anonymous shell and the next page may ask again', async () => {
		storage.set(SIGNED_IN, String(Date.now() + HOUR));
		fetchMock.mockRejectedValueOnce(new Error('offline'));
		const shell = await load();
		shell.followAccountShell(file());
		await settled();
		expect(shell.accountShellOf(file())).toEqual(anonymous);
		shell.followAccountShell(file());
		await settled();
		expect(fetchMock).toHaveBeenCalledTimes(2);
		expect(shell.accountShellOf(file()).session).not.toBeNull();
	});

	it('a sign-in under way asks even without a remembered one, then stops being under way', async () => {
		const shell = await load();
		shell.setAuthPendingMarker();
		shell.followAccountShell(file());
		await settled();
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(storage.has(PENDING)).toBe(false);
	});

	it('the log-in link finds a sign-in this window missed, on a file and on a rendered page', async () => {
		const shell = await load();
		const { refreshAll } = await import('$app/navigation');
		shell.followAccountShell(file());
		await shell.recheckAccount();
		expect(shell.accountShellOf(file()).session?.user.id).toBe('u1');
		expect(refreshAll).not.toHaveBeenCalled();
		runsIn.data = { ...anonymous, staticDelivery: false, locale: 'en' };
		await shell.recheckAccount();
		expect(refreshAll).toHaveBeenCalledTimes(1);
	});

	it('the log-in link of an anonymous reader asks once and changes nothing', async () => {
		fetchMock.mockImplementation(async () => new Response(null, { status: 401 }));
		const shell = await load();
		shell.followAccountShell(file());
		await shell.recheckAccount();
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(shell.accountShellOf(file())).toEqual(anonymous);
		expect(storage.has(SIGNED_IN)).toBe(false);
	});

	it('a sign-out makes every following file anonymous', async () => {
		const shell = await load();
		shell.followAccountShell({ ...signedIn(), staticDelivery: false });
		shell.forgetAccountShell();
		expect(shell.accountShellOf(file())).toEqual(anonymous);
		expect(storage.has(SIGNED_IN)).toBe(false);
	});

	it('the server keeps no account between requests', async () => {
		runsIn.browser = false;
		const shell = await load();
		shell.followAccountShell({ ...signedIn(), staticDelivery: false });
		storage.set(SIGNED_IN, String(Date.now() + HOUR));
		shell.followAccountShell(file());
		await settled();
		expect(fetchMock).not.toHaveBeenCalled();
		expect(shell.accountShellOf(file())).toEqual(anonymous);
	});
});
