/**
 * NAVIGATION COVERAGE GATE. Every account and admin page is reachable from the one nav
 * registry: it is an admin sidebar item, an admin section tab (`adminSectionTabs`), an account
 * section (`accountSections`), or a page reached from a listed parent page (detail and settings
 * pages). A page added under `/account` or `/admin` with no entry fails here, naming the lists.
 * A `REACHED_FROM` entry whose page no longer exists fails too, so the list cannot go stale.
 */
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { accountSections } from './account';
import { adminNavGroups, adminSectionTabs } from './admin';

const ROUTES = join(process.cwd(), 'src/routes/[[locale=locale]]');

/** Pages a registry entry does not list, with the page they are reached from. */
const REACHED_FROM: Readonly<Record<string, string>> = {
	'/account/feedback': '/account/data',
	'/account/notifications': '/account/overview',
	'/account/notifications/settings': '/account/notifications',
	'/account/notifications/settings/discord/callback': '/account/notifications/settings',
	'/admin/content/posts/preview/[slug]/[locale]': '/admin/content/posts',
	'/admin/feedback/[id]': '/admin/feedback',
};

function pages(dir: string, prefix: string): string[] {
	const found: string[] = [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		if (!entry.isDirectory()) continue;
		const path = `${prefix}/${entry.name}`;
		const full = join(dir, entry.name);
		if (existsSync(join(full, '+page.svelte'))) found.push(path);
		found.push(...pages(full, path));
	}
	return found;
}

const listed = new Set<string>([
	...adminNavGroups.flatMap((g) => g.items.map((i) => i.href)),
	...Object.values(adminSectionTabs).flatMap((tabs) => tabs.map((t) => t.href)),
	...accountSections.map((s) => s.href),
]);

describe('every account and admin page is in the nav registry', () => {
	const all = [...pages(join(ROUTES, 'account'), '/account'), ...pages(join(ROUTES, 'admin'), '/admin')];

	it('finds the pages (the scan itself works)', () => {
		expect(all.length).toBeGreaterThan(20);
	});

	it.each(all)('%s is listed or reached from a listed page', (page) => {
		const parent = REACHED_FROM[page];
		if (parent) {
			expect(listed.has(parent) || REACHED_FROM[parent] !== undefined, `${page}: parent ${parent} is not listed`).toBe(
				true,
			);
			return;
		}
		expect(listed.has(page), `${page}: add it to src/lib/nav (admin.ts, account.ts) or to REACHED_FROM`).toBe(true);
	});

	it('REACHED_FROM names only existing pages', () => {
		for (const page of Object.keys(REACHED_FROM)) expect(all, page).toContain(page);
	});

	it('every registry entry is a page, or a section root that redirects to one', () => {
		for (const href of listed) {
			const redirects = existsSync(join(ROUTES, href, '+page.server.ts')) || existsSync(join(ROUTES, href, '+page.ts'));
			expect(all.includes(href) || redirects, href).toBe(true);
		}
	});
});
