import { type BrowserContext, expect, type Page, test } from '@playwright/test';

/** Signing in from a page served as a file. Runs on a production build: `docs/blueprint/testing/strategy.md`. */

test.use({ serviceWorkers: 'block' });

const PAGE = '/foundation';
const HOUR = 3_600_000;
const session = {
	user: { id: 'ada', name: 'Ada', email: 'ada@example.test', image: null },
	expiresAt: new Date(Date.now() + 100 * HOUR).toISOString(),
};

/** The server of a signed-in reader: it names the account and sends them off the sign-in pages. */
async function answerAsSignedIn(context: BrowserContext) {
	await context.route('**/api/account/shell**', (route) =>
		route.fulfill({ json: { data: { session, isAdmin: false, announcements: [] } } }),
	);
	await context.route('**/auth/{login,verify}/__data.json**', (route) =>
		route.fulfill({ json: { type: 'redirect', location: PAGE } }),
	);
}

async function openAnonymously(context: BrowserContext, page: Page) {
	await context.addCookies([{ name: 'v10r_consent', value: 'necessary', url: test.info().project.use.baseURL }]);
	await page.goto(PAGE);
	await expect(logIn(page)).toBeVisible();
}

const logIn = (page: Page) => page.getByRole('link', { name: 'Log in' });
const accountButton = (page: Page) => page.getByRole('button', { name: 'User menu' });

test('a code typed on the way back to a file shows the account there', async ({ context, page }) => {
	await openAnonymously(context, page);
	await page.evaluate(
		([returnTo]) =>
			localStorage.setItem(
				'v10r:pending-otp',
				JSON.stringify({ email: 'ada@example.test', returnTo, sentAt: Date.now() }),
			),
		[PAGE],
	);
	await logIn(page).click();
	await page.getByRole('button', { name: 'Enter code' }).click();
	await page.waitForURL('**/auth/verify**');
	await context.route('**/api/auth/sign-in/email-otp', async (route) => {
		await answerAsSignedIn(context);
		await route.fulfill({ json: { token: 'token', user: session.user } });
	});
	await page.locator('input[autocomplete="one-time-code"]').pressSequentially('123456');
	await page.getByRole('button', { name: 'Verify' }).click();
	await page.waitForURL(`**${PAGE}`);
	await expect(accountButton(page)).toBeVisible();
	await expect(logIn(page)).toHaveCount(0);
});

test('the log-in link shows the account when this window missed the sign-in', async ({ context, page }) => {
	await openAnonymously(context, page);
	await answerAsSignedIn(context);
	await logIn(page).click();
	await expect(accountButton(page)).toBeVisible();
	await expect(page).toHaveURL(new RegExp(`${PAGE}$`));
});
