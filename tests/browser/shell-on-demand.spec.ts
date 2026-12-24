import { expect, type Page, type Route, test } from '@playwright/test';

/** Parts of the shell that a first visit does not download. Runs on a production build: `docs/blueprint/testing/strategy.md`. */

test.use({ serviceWorkers: 'block' });

const PAGE = '/impressum';
const SCRIPTS = '**/_app/immutable/**/*.js';
/** The rail opens under the pointer, and its button then shows the name instead of saying it. */
const MENU_BUTTON = /^User menu/;

/** Until the scripts warmed at idle are in, so whatever is requested later belongs to the account. */
const scriptsSettled = (page: Page) =>
	page.waitForFunction(() => {
		const seen = window as unknown as { __scripts?: number; __since?: number };
		const count = performance.getEntriesByType('resource').filter((entry) => entry.name.endsWith('.js')).length;
		if (seen.__scripts !== count) Object.assign(seen, { __scripts: count, __since: performance.now() });
		return performance.now() - (seen.__since ?? 0) > 1000;
	});

async function signIn(page: Page, expiresInMs = 7 * 24 * 3600 * 1000) {
	const expiresAt = new Date(Date.now() + expiresInMs).toISOString();
	const user = { id: 'reader-1', name: 'Ada', email: 'ada@example.test' };
	let answer: () => void = () => {};
	const allowed = new Promise<void>((resolve) => {
		answer = resolve;
	});
	await page.addInitScript(() => localStorage.setItem('v10r:signed-in-until', String(Date.now() + 1000)));
	await page.route('**/api/account/shell**', async (route) => {
		await allowed;
		await route.fulfill({ json: { data: { session: { user, expiresAt }, isAdmin: false, announcements: [] } } });
	});
	await page.context().addCookies([{ name: 'v10r_consent', value: 'necessary', url: test.info().project.use.baseURL }]);
	const asked = page.waitForRequest('**/api/account/shell**');
	await page.goto(PAGE);
	await asked;
	await scriptsSettled(page);
	return answer;
}

async function holdLaterScripts(page: Page) {
	const held: Route[] = [];
	await page.route(SCRIPTS, (route) => void held.push(route));
	return {
		count: () => held.length,
		async release() {
			await page.unroute(SCRIPTS);
			await Promise.all(held.splice(0).map((route) => route.continue()));
		},
		async refuse() {
			await Promise.all(held.splice(0).map((route) => route.abort()));
		},
	};
}

test('the shortcuts help and search open on their first key, also without a network', async ({ page, context }) => {
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	await page.goto(PAGE, { waitUntil: 'networkidle' });
	await context.setOffline(true);
	await page.keyboard.press('Shift+?');
	await expect(page.getByRole('dialog', { name: 'Keyboard Shortcuts' })).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(page.getByRole('dialog', { name: 'Keyboard Shortcuts' })).toBeHidden();
	await page.keyboard.press('Control+k');
	await expect(page.getByRole('combobox')).toBeVisible();
	expect(errors).toEqual([]);
});

test('an account brings its menu, which opens by pointer and keyboard and asks before signing out', async ({
	page,
}) => {
	const answer = await signIn(page);
	await expect(page.getByRole('link', { name: 'Log in' })).toBeVisible();
	answer();
	const button = page.getByRole('button', { name: MENU_BUTTON });
	await expect(button).toHaveAttribute('data-state', 'closed');
	await button.click();
	await expect(page.getByRole('menuitem', { name: 'Account' })).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(page.getByRole('menu')).toBeHidden();
	await expect(button).toBeFocused();
	await page.keyboard.press('Enter');
	await page.getByRole('menuitem', { name: 'Sign out' }).click();
	await expect(page.getByRole('dialog')).toContainText('Sign out');
});

test('a press before the account menu arrived opens it on arrival and keeps the focus', async ({ page }) => {
	const answer = await signIn(page);
	const later = await holdLaterScripts(page);
	answer();
	const button = page.getByRole('button', { name: MENU_BUTTON });
	await button.focus();
	await page.keyboard.press('Enter');
	expect(later.count()).toBeGreaterThan(0);
	await expect(page.getByRole('menu')).toBeHidden();
	await later.release();
	await expect(page.getByRole('menuitem', { name: 'Account' })).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(button).toBeFocused();
});

test('an account menu that cannot be downloaded offers a reload', async ({ page }) => {
	const answer = await signIn(page);
	const later = await holdLaterScripts(page);
	answer();
	await page.getByRole('button', { name: MENU_BUTTON }).click();
	await later.refuse();
	await expect(
		page.getByRole('region', { name: 'Notifications' }).getByRole('button', { name: 'Reload' }),
	).toBeVisible();
});

test('the account menu opens inside the phone drawer and Escape peels one layer', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	const answer = await signIn(page);
	answer();
	await page.getByRole('button', { name: 'Open menu' }).click();
	const drawer = page.locator('.sidebar-drawer');
	await drawer.getByRole('button', { name: 'User menu' }).click();
	await expect(page.getByRole('menuitem', { name: 'Theme' })).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(page.getByRole('menu')).toBeHidden();
	await expect(drawer).toBeVisible();
});

test('a session that ends while the network is gone still says so', async ({ page, context }) => {
	const answer = await signIn(page, 12_000);
	answer();
	await expect(page.getByRole('button', { name: MENU_BUTTON })).toHaveAttribute('data-state', 'closed');
	await scriptsSettled(page);
	await context.setOffline(true);
	await expect(page.getByRole('dialog', { name: 'Session Expired' })).toBeVisible({ timeout: 20_000 });
});

test('the cookie choices open without a network and are kept while the panel is folded', async ({ page, context }) => {
	await page.goto(PAGE);
	const banner = page.getByRole('dialog', { name: 'Cookie preferences' });
	await expect(banner).toBeVisible();
	await scriptsSettled(page);
	await context.setOffline(true);
	await banner.getByRole('button', { name: 'Customize' }).click();
	await banner.getByRole('switch', { name: 'Analytics' }).click();
	await banner.getByRole('button', { name: 'Hide options' }).click();
	await banner.getByRole('button', { name: 'Customize' }).click();
	await expect(banner.getByRole('switch', { name: 'Analytics' })).toBeChecked();
	await banner.getByRole('button', { name: 'Save preferences' }).click();
	await expect(banner).toBeHidden();
	expect((await context.cookies()).find((cookie) => cookie.name === 'v10r_consent')?.value).toBe('analytics');
});

test('a rail link is one tab stop named and hinted like the other rail controls', async ({ page }) => {
	await page.goto(PAGE);
	const home = page.locator('.sidebar-desktop nav').getByRole('link', { name: 'Home' });
	await expect(home).toHaveAttribute('title', 'Home');
	expect(await home.evaluate((link) => link.closest('button'))).toBeNull();
});
