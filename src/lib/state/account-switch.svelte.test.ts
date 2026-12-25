import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const app = vi.hoisted(() => ({
	data: {} as Record<string, unknown>,
	refreshAll: vi.fn(async () => {}),
}));
vi.mock('$app/env', () => ({ browser: true }));
vi.mock('$app/navigation', () => ({ refreshAll: app.refreshAll }));
vi.mock('$app/state', () => ({
	page: {
		get data() {
			return app.data;
		},
	},
}));

const SIGNED_IN = 'v10r:signed-in-until';
const START = Date.parse('2026-12-25T12:00:00Z');
const NO_ACCOUNT = { session: null, isAdmin: false, announcements: [] };
const file = { ...NO_ACCOUNT, staticDelivery: true, locale: 'en' };

const account = (id: string, days: number) => ({
	session: {
		expiresAt: new Date(START + days * 86_400_000),
		user: { id, email: `${id}@example.test`, name: id, image: null },
	},
	isAdmin: false,
	announcements: [],
});
const ada = account('ada', 5);
const bob = account('bob', 7);
const rendered = (shell: object) => ({ ...shell, staticDelivery: false, locale: 'en' });

type Answer = typeof ada | typeof NO_ACCOUNT;
const respond = (shell: Answer) =>
	shell.session ? Response.json({ data: shell }) : Response.json({ error: { code: 'unauthorized' } }, { status: 401 });

let storage: Map<string, string>;
let signedInAs: Answer;
let reload: ReturnType<typeof vi.fn>;
let ask: ReturnType<typeof vi.fn>;
let wake: () => Promise<void>;
let restoreFromBackForwardCache: () => Promise<void>;

function inAnotherTab(shell: Answer) {
	signedInAs = shell;
	if (shell.session) storage.set(SIGNED_IN, String(shell.session.expiresAt.getTime()));
	else storage.clear();
}

const settled = () => vi.advanceTimersByTimeAsync(0);

function heldAnswer() {
	let release!: () => void;
	const asCookieWas = signedInAs;
	ask.mockImplementationOnce(
		() =>
			new Promise<Response>((resolve) => {
				release = () => resolve(respond(asCookieWas));
			}),
	);
	return () => {
		release();
		return settled();
	};
}

async function openTab() {
	vi.resetModules();
	const listeners = new Map<string, (event: { persisted: boolean }) => void>();
	const listen = (type: string, run: () => void) => listeners.set(type, run);
	reload = vi.fn();
	vi.stubGlobal('window', { addEventListener: listen });
	vi.stubGlobal('document', { addEventListener: listen, visibilityState: 'visible' });
	vi.stubGlobal('location', { reload });
	const shell = await import('./account-shell.svelte.ts');
	shell.initSessionRefresh();
	wake = async () => {
		listeners.get('focus')?.({ persisted: false });
		await settled();
	};
	restoreFromBackForwardCache = async () => {
		listeners.get('pageshow')?.({ persisted: true });
		await settled();
	};
	const visit = async (data: Record<string, unknown>) => {
		app.data = data;
		shell.followAccountShell(data);
		await settled();
	};
	return { ...shell, visit, shown: () => shell.accountShellOf(app.data).session?.user.id ?? null };
}

beforeEach(() => {
	vi.useFakeTimers({ now: START });
	storage = new Map();
	signedInAs = ada;
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => storage.get(key) ?? null,
		setItem: (key: string, value: string) => storage.set(key, value),
		removeItem: (key: string) => storage.delete(key),
	});
	ask = vi.fn(async () => respond(signedInAs));
	vi.stubGlobal('fetch', ask);
	app.refreshAll.mockReset().mockImplementation(async () => {
		if (!app.data.staticDelivery) app.data = rendered(signedInAs);
	});
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe('an account answer that arrives late', () => {
	it('is dropped after a sign-out', async () => {
		inAnotherTab(ada);
		const tab = await openTab();
		const arrive = heldAnswer();
		await tab.visit(file);
		tab.forgetAccountShell();
		signedInAs = NO_ACCOUNT;
		await arrive();
		expect(tab.shown()).toBeNull();
		expect(storage.has(SIGNED_IN)).toBe(false);
	});

	it('is dropped after a sign-out also where the browser refuses storage', async () => {
		const tab = await openTab();
		await tab.visit(file);
		const refuse = () => {
			throw new DOMException('denied', 'SecurityError');
		};
		vi.stubGlobal('localStorage', { getItem: refuse, setItem: refuse, removeItem: refuse });
		const arrive = heldAnswer();
		await restoreFromBackForwardCache();
		expect(ask).toHaveBeenCalledTimes(1);
		tab.forgetAccountShell();
		signedInAs = NO_ACCOUNT;
		await arrive();
		expect(tab.shown()).toBeNull();
	});

	it('never puts the previous account over the one signed in meanwhile', async () => {
		inAnotherTab(ada);
		const tab = await openTab();
		const arrive = heldAnswer();
		await tab.visit(file);
		inAnotherTab(bob);
		await arrive();
		expect(tab.shown()).toBe('bob');
		expect(storage.get(SIGNED_IN)).toBe(String(bob.session.expiresAt.getTime()));
		expect(ask).toHaveBeenCalledTimes(2);
	});

	it('is kept when another tab only heard the same answer first', async () => {
		storage.set(SIGNED_IN, '1');
		const tab = await openTab();
		const arrive = heldAnswer();
		await tab.visit(file);
		inAnotherTab(ada);
		await arrive();
		expect(tab.shown()).toBe('ada');
		expect(ask).toHaveBeenCalledTimes(1);
	});
});

describe('a tab left open while the account changes in another one', () => {
	it.each([
		['a page served as a file', file],
		['a rendered page', rendered(ada)],
	])('shows nobody after a sign-out there, on %s', async (_label, data) => {
		inAnotherTab(ada);
		const tab = await openTab();
		await tab.visit(data);
		expect(tab.shown()).toBe('ada');
		inAnotherTab(NO_ACCOUNT);
		await wake();
		expect(tab.shown()).toBeNull();
	});

	it.each([
		['a page served as a file', file],
		['a rendered page', rendered(ada)],
	])('starts over for another account, on %s', async (_label, data) => {
		inAnotherTab(ada);
		const tab = await openTab();
		await tab.visit(data);
		inAnotherTab(bob);
		await wake();
		expect(reload).toHaveBeenCalledTimes(1);
	});

	it('asks nothing on wake while the account is the same', async () => {
		inAnotherTab(ada);
		const tab = await openTab();
		await tab.visit(file);
		for (let i = 0; i < 5; i++) {
			vi.advanceTimersByTime(60_000);
			await wake();
		}
		expect(ask).toHaveBeenCalledTimes(1);
		expect(app.refreshAll).not.toHaveBeenCalled();
	});

	it('asks once and refreshes nothing when the same session only slid forward', async () => {
		inAnotherTab(ada);
		const tab = await openTab();
		await tab.visit(rendered(ada));
		inAnotherTab(account('ada', 9));
		await wake();
		await wake();
		expect(ask).toHaveBeenCalledTimes(1);
		expect(app.refreshAll).not.toHaveBeenCalled();
		expect(reload).not.toHaveBeenCalled();
	});

	it('asks at most once per wake while the server cannot be reached, then catches up', async () => {
		inAnotherTab(ada);
		const tab = await openTab();
		await tab.visit(file);
		inAnotherTab(bob);
		ask.mockClear();
		ask.mockRejectedValue(new Error('offline'));
		for (let i = 0; i < 3; i++) await wake();
		expect(ask).toHaveBeenCalledTimes(3);
		ask.mockImplementation(async () => respond(signedInAs));
		await wake();
		expect(reload).toHaveBeenCalledTimes(1);
	});
});

describe('a document serves one account', () => {
	it('starts over when a second account signs in, also after a time signed out', async () => {
		const tab = await openTab();
		await tab.visit(rendered(ada));
		await tab.visit(rendered(NO_ACCOUNT));
		expect(reload).not.toHaveBeenCalled();
		await tab.visit(rendered(bob));
		expect(reload).toHaveBeenCalledTimes(1);
	});

	it('keeps the page for the same account signing in again', async () => {
		const tab = await openTab();
		await tab.visit(rendered(ada));
		await tab.visit(rendered(NO_ACCOUNT));
		await tab.visit(rendered(account('ada', 9)));
		expect(reload).not.toHaveBeenCalled();
	});
});
