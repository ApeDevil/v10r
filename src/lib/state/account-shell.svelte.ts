/**
 * The signed-in account in the browser, for the application shell of every page.
 *
 * A rendered page carries the account in its layout data. A page served as a file carries none:
 * signed-in and anonymous readers get the same file (#lib/server/http/static-delivery.ts), so the
 * browser fills the shell in itself. What a rendered page showed is kept for the files that follow
 * it, and a document that starts on a file asks `GET /api/account/shell` once, only when this
 * browser remembers a sign-in that has not yet expired or one that is under way. An anonymous
 * reader never asks, so a file costs them nothing.
 *
 * What is remembered on the device is the sign-in's expiry time alone, under `MARKER_KEY`; the
 * server's sign-out erases it with the rest of site storage (`Clear-Site-Data`).
 */
import { getContext, setContext } from 'svelte';
import type { AccountShell } from '#lib/server/http/account-shell.ts';
import { browser } from '$app/env';

export const ANONYMOUS_SHELL: AccountShell = { session: null, isAdmin: false, announcements: [] };

const MARKER_KEY = 'v10r:signed-in-until';
const ENDPOINT = '/api/account/shell';
const CONTEXT = Symbol('account-shell');

let known = $state<AccountShell | null>(null);
let asking: Promise<void> | null = null;

/** The layout data of any page in the locale layout: a rendered page's account, or a file's none. */
interface ShellData extends AccountShell {
	staticDelivery: boolean;
}

/** The account the shell shows for this page's data. */
export function accountShellOf(data: ShellData): AccountShell {
	if (!data.staticDelivery) return { session: data.session, isAdmin: data.isAdmin, announcements: data.announcements };
	return known ?? ANONYMOUS_SHELL;
}

/** Whether the browser knows of a signed-in account, from a rendered page or the endpoint. */
export function knownSignedIn(): boolean {
	return known?.session != null;
}

function remember(shell: AccountShell): void {
	known = shell;
	try {
		if (shell.session) localStorage.setItem(MARKER_KEY, String(new Date(shell.session.expiresAt).getTime()));
		else localStorage.removeItem(MARKER_KEY);
	} catch {}
}

/** A rendered page states the account; the files served after it show the same. */
export function rememberAccountShell(shell: AccountShell): void {
	if (browser) remember(shell);
}

/** After a sign-out: the shell of every page is anonymous again. */
export function forgetAccountShell(): void {
	if (browser) remember(ANONYMOUS_SHELL);
}

function expectsAccount(): boolean {
	try {
		const until = Number(localStorage.getItem(MARKER_KEY));
		return until > Date.now();
	} catch {
		return false;
	}
}

/**
 * On a page served as a file: ask the server for the account once, if this browser expects one.
 * `again` asks whatever is known or remembered, after something outside this window may have
 * changed it: a sign-in under way or completed elsewhere, a restored page.
 */
export function askAccountShell(locale: string, again = false): Promise<void> {
	if (!browser) return Promise.resolve();
	if (asking) return asking;
	if (!again && known) return Promise.resolve();
	if (!again && !expectsAccount()) return Promise.resolve();
	asking = fetch(`${ENDPOINT}?locale=${encodeURIComponent(locale)}`, { credentials: 'same-origin' })
		.then(async (response) => {
			if (response.status === 401) remember(ANONYMOUS_SHELL);
			else if (response.ok) remember(((await response.json()) as { data: AccountShell }).data);
		})
		.catch(() => {})
		.finally(() => {
			asking = null;
		});
	return asking;
}

export function setAccountShellContext(current: () => AccountShell): void {
	setContext(CONTEXT, current);
}

/** Reads the account the shell of the current page shows; call it inside a reactive read. */
export function getAccountShell(): () => AccountShell {
	return getContext<(() => AccountShell) | undefined>(CONTEXT) ?? (() => ANONYMOUS_SHELL);
}
