import { renderedAccount } from '#lib/server/http/account-shell.ts';
import { requireAdmin } from '#lib/server/http/guards.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals, url }) => {
	requireAdmin(locals, url.pathname + url.search);
	return renderedAccount(locals);
};
