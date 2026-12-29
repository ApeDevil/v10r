import { type BrowserContext, expect, type Page, test } from '@playwright/test';

/** Two accounts in one browser. Runs on a production build, whose pages are files: `docs/blueprint/testing/strategy.md`. */

test.use({ serviceWorkers: 'block' });

const PAGE = '/impressum';
const SIGNED_IN = 'v10r:signed-in-until';
const HOUR = 3_600_000;
const ada = { id: 'ada', name: 'Ada', email: 'ada@example.test', expiresAt: Date.now() + 100 * HOUR };
const bob = { id: 'bob', name: 'Bob', email: 'bob@example.test', expiresAt: Date.now() + 200 * HOUR };
type Account = typeof ada | null;

async function openBrowser(context: BrowserContext) {
	let signedInAs: Account = ada;
	const asked: string[] = [];
	await context.addCookies([{ name: 'v10r_consent', value: 'necessary', url: test.info().project.use.baseURL }]);
	await context.route('**/api/account/shell**', async (route) => {
		asked.push(signedInAs?.id ?? 'nobody');
		if (!signedInAs) return route.fulfill({ status: 401, json: { error: { code: 'unauthorized' } } });
		const { expiresAt, ...user } = signedInAs;
		const session = { user, expiresAt: new Date(expiresAt).toISOString() };
		await route.fulfill({ json: { data: { session, isAdmin: false, announcements: [] } } });
	});
	const other = await context.newPage();
	await other.goto(PAGE);
	const change = async (account: Account) => {
		signedInAs = account;
		await other.evaluate(
			([key, expiry]) => (expiry ? localStorage.setItem(key, expiry) : localStorage.clear()),
			[SIGNED_IN, account ? String(account.expiresAt) : ''],
		);
	};
	await change(ada);
	const page = await context.newPage();
	await page.goto(PAGE);
	await expect(accountButton(page, 'Ada')).toBeVisible();
	asked.length = 0;
	return { page, change, asked };
}

const accountButton = (page: Page, name: string) =>
	page.getByRole('button', { name: 'User menu' }).filter({ hasText: name });
const comeBackTo = (page: Page) => page.evaluate(() => void window.dispatchEvent(new Event('focus')));
const mark = (page: Page) => page.evaluate(() => void Object.assign(window, { servedAda: true }));
const isMarked = (page: Page) => page.evaluate(() => 'servedAda' in window);

test('coming back to a tab after signing out in another one shows nobody', async ({ context }) => {
	const { page, change, asked } = await openBrowser(context);
	await change(null);
	await comeBackTo(page);
	await expect(page.getByRole('link', { name: 'Log in' })).toBeVisible();
	await expect(accountButton(page, 'Ada')).toHaveCount(0);
	expect(asked).toEqual(['nobody']);
});

test('coming back after another account signed in opens a new document for it', async ({ context }) => {
	const { page, change, asked } = await openBrowser(context);
	await mark(page);
	await change(bob);
	const newDocument = page.waitForEvent('load');
	await comeBackTo(page);
	await newDocument;
	expect(await isMarked(page)).toBe(false);
	await expect(accountButton(page, 'Bob')).toBeVisible();
	expect(asked).toEqual(['bob', 'bob']);
});

test('coming back with the same account asks nothing', async ({ context }) => {
	const { page, asked } = await openBrowser(context);
	await mark(page);
	for (let i = 0; i < 5; i++) await comeBackTo(page);
	await page.waitForTimeout(300);
	expect(asked).toEqual([]);
	expect(await isMarked(page)).toBe(true);
});
