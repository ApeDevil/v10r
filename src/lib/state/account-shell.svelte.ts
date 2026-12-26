/**
 * The signed-in account in the browser, for the application shell of every page.
 *
 * A rendered page carries the account in its layout data. A page served as a file carries none:
 * signed-in and anonymous readers get the same file (#lib/server/http/static-delivery.ts), so the
 * browser fills the shell in itself. What a rendered page showed is kept for the files that follow
 * it, and a document that starts on a file asks `GET /api/account/shell` once, only when this
 * browser remembers a sign-in or one is under way. An anonymous reader never asks, so a file costs
 * them nothing.
 *
 * A remembered sign-in is asked for even after the expiry it remembers: the session slides forward
 * on any request the server answers (`updateAge`), the beacons and API calls of a file page among
 * them, so the cookie routinely outlives the last expiry this browser saw. The server's 401 is what
 * ends a sign-in here, at the cost of one request per lapsed session.
 *
 * The account goes stale in three ways, all caught when the window wakes: a bfcache restore
 * predates a sign-in or sign-out made meanwhile; in an installed PWA an OAuth or magic-link sign-in
 * completes in the system browser while this window never navigates; and another tab signs out or
 * switches account. The last one shows without a request, because the expiry this browser remembers
 * is no longer the one this window heard. A window none of this happened to does nothing on wake.
 *
 * A document serves one account. Module state, open streams and preloaded data belong to the
 * account that made them, so a second account starts with a new document instead of a list of
 * things to clear.
 *
 * On the device: the sign-in's expiry time (`SIGNED_IN_KEY`) and the time a sign-in was started
 * (`PENDING_KEY`). The server's sign-out erases both with the rest of site storage
 * (`Clear-Site-Data`).
 */
import { untrack } from 'svelte';
import type { AccountShell } from '#lib/server/http/account-shell.ts';
import { browser } from '$app/env';
import { refreshAll } from '$app/navigation';
import { page } from '$app/state';

export const ANONYMOUS_SHELL: AccountShell = { session: null, isAdmin: false, announcements: [] };

const SIGNED_IN_KEY = 'v10r:signed-in-until';
const PENDING_KEY = 'v10r:auth-pending';
const PENDING_TTL_MS = 10 * 60 * 1000;
const MIN_REFRESH_INTERVAL_MS = 5_000;

let known = $state<AccountShell | null>(null);
let servedAccount: string | undefined;
let asking: Promise<void> | null = null;
let waking = false;
let lastRefresh = 0;

/** The layout data of any page in the locale layout: a rendered page's account, or a file's none. */
interface ShellData extends AccountShell {
	staticDelivery: boolean;
	locale: string;
}
type PageShellData = Partial<ShellData> & Record<string, unknown>;

/** The account the shell shows for a page's data (`page.data` or a layout's `data`). */
export function accountShellOf(data: PageShellData): AccountShell {
	return data.staticDelivery ? (known ?? ANONYMOUS_SHELL) : (data as AccountShell);
}

const signedIn = () => accountShellOf(page.data).session != null;

const expiryOf = ({ session }: AccountShell) => (session ? String(new Date(session.expiresAt).getTime()) : null);

function remember(shell: AccountShell): void {
	known = shell;
	const expiry = expiryOf(shell);
	try {
		if (expiry) localStorage.setItem(SIGNED_IN_KEY, expiry);
		else localStorage.removeItem(SIGNED_IN_KEY);
	} catch {}
	const account = shell.session?.user.id;
	if (!account) return;
	servedAccount ??= account;
	if (servedAccount !== account) location.reload();
}

/** After a sign-out: the shell of every page is anonymous again. */
export function forgetAccountShell(): void {
	if (browser) remember(ANONYMOUS_SHELL);
}

/** Flag that a sign-in was started whose completion may happen outside this window. */
export function setAuthPendingMarker(): void {
	try {
		localStorage.setItem(PENDING_KEY, String(Date.now()));
	} catch {}
}

export function clearAuthPendingMarker(): void {
	try {
		localStorage.removeItem(PENDING_KEY);
	} catch {}
}

function authPending(): boolean {
	try {
		const started = localStorage.getItem(PENDING_KEY);
		if (started && Date.now() - Number(started) <= PENDING_TTL_MS) return true;
		localStorage.removeItem(PENDING_KEY);
	} catch {}
	return false;
}

function rememberedExpiry(): string | null {
	try {
		return localStorage.getItem(SIGNED_IN_KEY);
	} catch {
		return null;
	}
}

function accountChangedElsewhere(): boolean {
	try {
		return known?.session != null && localStorage.getItem(SIGNED_IN_KEY) !== expiryOf(known);
	} catch {
		return false;
	}
}

/**
 * Ask the server for the account, once at a time. `again` asks whatever is known or remembered,
 * after something outside this window may have changed it.
 */
function ask(locale: string, again: boolean): Promise<void> {
	if (asking) return asking;
	const shown = known;
	const remembered = rememberedExpiry();
	if (!again && (shown || !remembered)) return Promise.resolve();
	/** An answer describes the account the request left with; a sign-out or switch since then wins. */
	const accept = (answer: AccountShell): boolean => {
		const now = rememberedExpiry();
		const current = (known === shown && now === remembered) || now === expiryOf(answer);
		if (current) remember(answer);
		return current || !now;
	};
	asking = fetch(`/api/account/shell?locale=${encodeURIComponent(locale)}`, { credentials: 'same-origin' })
		.then(async (response) => {
			if (response.status === 401) return accept(ANONYMOUS_SHELL);
			return !response.ok || accept(((await response.json()) as { data: AccountShell }).data);
		})
		.catch(() => true)
		.then((settled) => {
			asking = null;
			if (!settled) return ask(locale, true);
		});
	return asking;
}

/** Called for every page: a rendered one states the account, on a file the browser asks for it. */
export function followAccountShell(data: PageShellData): void {
	if (!browser) return;
	if (!data.staticDelivery) {
		remember(data as AccountShell);
		return;
	}
	untrack(() => {
		const pending = authPending();
		void ask(String(data.locale), pending).then(() => {
			if (pending && signedIn()) clearAuthPendingMarker();
		});
	});
}

async function refresh(): Promise<void> {
	const now = Date.now();
	if (now - lastRefresh < MIN_REFRESH_INTERVAL_MS) return;
	lastRefresh = now;
	await refreshAll();
	if (page.data.staticDelivery) await ask(page.data.locale, true);
	if (signedIn()) clearAuthPendingMarker();
}

/** Asks before refreshing: a session that only slid forward must not reload data under a form. */
async function followOtherTab(): Promise<void> {
	await ask(page.data.locale, true);
	if (!known?.session && !page.data.staticDelivery) await refreshAll();
}

/**
 * For the log-in link: someone whose sign-in this window missed is sent straight back by the sign-in
 * page, so the link itself has to find the account.
 */
export async function recheckAccount(): Promise<void> {
	await ask(page.data.locale, true);
	if (known?.session && !signedIn()) await refreshAll();
}

function onWake(): void {
	if (accountChangedElsewhere()) void followOtherTab();
	else if (signedIn()) clearAuthPendingMarker();
	else if (authPending()) void refresh();
}

/** Revalidate the account when the window wakes. Idempotent. */
export function initSessionRefresh(): void {
	if (!browser || waking) return;
	waking = true;
	// A bfcache restore always revalidates: it may be stale either way, and Clear-Site-Data does not
	// evict the bfcache in every browser.
	window.addEventListener('pageshow', (e) => {
		if (e.persisted) void refresh();
	});
	window.addEventListener('focus', onWake);
	document.addEventListener('visibilitychange', () => {
		if (document.visibilityState === 'visible') onWake();
	});
}
