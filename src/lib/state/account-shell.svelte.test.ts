import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The account shell of a page served as a file: an anonymous reader never asks the server, a
 * browser that remembers a sign-in asks once per document, and nothing is kept on the server.
 */
const runsIn = vi.hoisted(() => ({ browser: true }));
vi.mock('$app/env', () => ({
	get browser() {
		return runsIn.browser;
	},
}));

const MARKER = 'v10r:signed-in-until';
const HOUR = 3_600_000;
const signedIn = (expiresAt = new Date(Date.now() + HOUR)) => ({
	session: { expiresAt, user: { id: 'u1', email: 'a@example.com', name: 'A', image: null } },
	isAdmin: false,
	announcements: [],
});
const anonymous = { session: null, isAdmin: false, announcements: [] };
const file = { ...anonymous, staticDelivery: true };

let storage: Map<string, string>;
let fetchMock: ReturnType<typeof vi.fn>;

async function load() {
	vi.resetModules();
	return import('./account-shell.svelte.ts');
}

beforeEach(() => {
	runsIn.browser = true;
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
		await shell.askAccountShell('en');
		expect(fetchMock).not.toHaveBeenCalled();
		expect(shell.accountShellOf(file)).toEqual(anonymous);
	});

	it('a rendered page names the account, and the files after it show it without a request', async () => {
		const shell = await load();
		const account = signedIn();
		expect(shell.accountShellOf({ ...account, staticDelivery: false })).toEqual(account);
		shell.rememberAccountShell(account);
		await shell.askAccountShell('en');
		expect(fetchMock).not.toHaveBeenCalled();
		expect(shell.accountShellOf(file).session?.user.id).toBe('u1');
		expect(Number(storage.get(MARKER))).toBe(account.session.expiresAt.getTime());
	});

	it('a document that starts on a file asks once when a sign-in is remembered', async () => {
		storage.set(MARKER, String(Date.now() + HOUR));
		const shell = await load();
		await Promise.all([shell.askAccountShell('de'), shell.askAccountShell('de')]);
		await shell.askAccountShell('de');
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(fetchMock.mock.calls[0][0]).toBe('/api/account/shell?locale=de');
		expect(shell.knownSignedIn()).toBe(true);
	});

	it('an expired sign-in is not asked for', async () => {
		storage.set(MARKER, String(Date.now() - 1));
		const shell = await load();
		await shell.askAccountShell('en');
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('a cookie the server does not accept leaves the anonymous shell and forgets the sign-in', async () => {
		storage.set(MARKER, String(Date.now() + HOUR));
		fetchMock.mockResolvedValueOnce(Response.json({ error: { code: 'unauthorized' } }, { status: 401 }));
		const shell = await load();
		await shell.askAccountShell('en');
		expect(shell.accountShellOf(file)).toEqual(anonymous);
		expect(storage.has(MARKER)).toBe(false);
	});

	it('a failed request keeps the anonymous shell and the next page may ask again', async () => {
		storage.set(MARKER, String(Date.now() + HOUR));
		fetchMock.mockRejectedValueOnce(new Error('offline'));
		const shell = await load();
		await shell.askAccountShell('en');
		expect(shell.accountShellOf(file)).toEqual(anonymous);
		await shell.askAccountShell('en');
		expect(fetchMock).toHaveBeenCalledTimes(2);
		expect(shell.knownSignedIn()).toBe(true);
	});

	it('a sign-out makes every following file anonymous', async () => {
		const shell = await load();
		shell.rememberAccountShell(signedIn());
		shell.forgetAccountShell();
		expect(shell.accountShellOf(file)).toEqual(anonymous);
		expect(storage.has(MARKER)).toBe(false);
	});

	it('the server keeps no account between requests', async () => {
		runsIn.browser = false;
		const shell = await load();
		shell.rememberAccountShell(signedIn());
		await shell.askAccountShell('en', true);
		expect(fetchMock).not.toHaveBeenCalled();
		expect(shell.accountShellOf(file)).toEqual(anonymous);
	});
});
