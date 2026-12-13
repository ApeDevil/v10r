/**
 * GET /api/account/shell — the account as the application shell shows it, for a page served as a
 * file (#lib/server/http/account-shell.ts). Asked once per document by a browser that remembers a
 * sign-in, never by an anonymous reader (#lib/state/account-shell.svelte.ts). A visitor without a
 * valid session, a forged or expired cookie included, gets 401 and the browser draws the anonymous
 * shell. Private and never stored: the hook marks every API response `no-store, private`.
 */

import { isLocale } from '#lib/paraglide/runtime.js';
import { readAccountShell } from '#lib/server/http/account-shell.ts';
import { guardApiUser } from '#lib/server/http/guards.ts';
import { apiOk } from '#lib/server/http/response.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, url }) => {
	const guard = guardApiUser(locals);
	if ('error' in guard) return guard.error;
	const asked = url.searchParams.get('locale');
	return apiOk(await readAccountShell(locals, asked && isLocale(asked) ? asked : locals.locale));
};
