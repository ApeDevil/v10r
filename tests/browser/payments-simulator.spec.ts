import { expect, type Page, test } from '@playwright/test';

const SIMULATOR = '/payments-simulator';
const SIMULATOR_ORIGIN = process.env.PAYMENTS_SIMULATOR_ORIGIN ?? 'http://localhost:5174';

function watchRequests(page: Page, origin: string) {
	const foreign: string[] = [];
	let scripts = 0;
	page.on('request', (request) => {
		const url = new URL(request.url());
		if (url.origin !== origin) foreign.push(request.url());
		if (request.resourceType() === 'script') scripts += 1;
	});
	return { foreign, scripts: () => scripts };
}

async function contribute(page: Page, cents = '1000') {
	await page.goto(SIMULATOR);
	await page.getByLabel(/Amount in euro cents/).fill(cents);
	await page.getByRole('button', { name: /^Contribute/ }).click();
	await expect(page.getByRole('heading', { name: 'Simulated checkout' })).toBeVisible();
}

const status = (page: Page) => page.getByTestId('attempt-status');
const credit = (page: Page) => page.getByTestId('attempt-credit');

test.describe('payments simulator (development only, PAYMENTS_SURFACE=simulator)', () => {
	test.use({ baseURL: SIMULATOR_ORIGIN });

	test.beforeEach(async ({ page }) => {
		const response = await page.request.get(SIMULATOR).catch(() => null);
		test.skip(
			response === null || response.status() === 404,
			'the dev server runs without PAYMENTS_SURFACE=simulator, so no simulator listener answers',
		);
	});

	test('the ordinary dev port refuses the simulator and still serves the rest of the site', async ({ playwright }) => {
		const devServer = await playwright.request.newContext({
			baseURL: process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:5173',
		});
		expect((await devServer.get(SIMULATOR)).status()).toBe(403);
		expect((await devServer.get('/')).status()).toBe(200);
		await devServer.dispose();
	});

	test('€10 success, a repeated notification, decline, retry and cancel stay on this machine', async ({
		page,
		baseURL,
	}) => {
		const requests = watchRequests(page, new URL(baseURL ?? '').origin);

		await expect(page.goto(SIMULATOR)).resolves.toBeTruthy();
		await expect(page.getByRole('note')).toContainText('Development only');

		await contribute(page);
		await page.getByRole('button', { name: /Pay \(succeeds/ }).click();
		await expect(page.getByTestId('result')).toHaveText('Notification applied to the attempt.');
		await expect(status(page)).toHaveText('paid');
		await expect(credit(page)).toHaveText('credited once');

		await page.getByRole('button', { name: 'Deliver the provider notification again' }).click();
		await expect(page.getByTestId('result')).toHaveText('Notification already processed: nothing changed.');
		await expect(credit(page)).toHaveText('credited once');

		await contribute(page);
		const declinedAddress = page.url();
		await page.getByRole('button', { name: /Pay \(declined/ }).click();
		await expect(page.getByTestId('result')).toContainText('Card declined (simulated)');
		await expect(status(page)).toHaveText('open');
		await expect(credit(page)).toHaveText('not credited');

		await contribute(page);
		await page.goto(declinedAddress);
		await expect(status(page)).toHaveText('expired');
		await expect(credit(page)).toHaveText('not credited');

		await page.goBack();
		await page.getByRole('button', { name: 'Cancel and return' }).click();
		await expect(status(page)).toHaveText('expired');
		await expect(credit(page)).toHaveText('not credited');

		await page.goto(SIMULATOR);
		await expect(page.locator('.attempts li[data-status="paid"]')).toHaveCount(1);
		await expect(page.locator('.attempts li[data-status="expired"]')).toHaveCount(2);

		expect(requests.foreign).toEqual([]);
		expect(requests.scripts()).toBe(0);
	});

	test('two independent browsers see and change only their own attempts', async ({ browser }) => {
		const alice = await (await browser.newContext()).newPage();
		const bob = await (await browser.newContext()).newPage();

		await contribute(alice);
		const aliceCheckout = new URL(alice.url()).pathname;

		const visit = await bob.goto(aliceCheckout);
		expect(visit?.status()).toBe(404);
		const forged = await bob.request.post(aliceCheckout, {
			form: { intent: 'pay' },
			headers: { origin: new URL(bob.url()).origin },
		});
		expect(forged.status()).toBe(404);

		await bob.goto(SIMULATOR);
		await expect(bob.locator('.attempts li')).toHaveCount(0);
		await contribute(bob);

		await alice.reload();
		await expect(status(alice)).toHaveText('open');
		await alice.goto(SIMULATOR);
		await expect(alice.locator('.attempts li')).toHaveCount(1);
	});

	test('a POST from another origin or with no origin changes nothing', async ({ page }) => {
		await contribute(page);
		const checkout = new URL(page.url()).pathname;
		for (const headers of [{ origin: 'http://evil.example' }, {}] as Record<string, string>[]) {
			const response = await page.request.post(checkout, { form: { intent: 'pay' }, headers });
			expect(response.status()).toBe(403);
		}
		await page.reload();
		await expect(status(page)).toHaveText('open');
	});

	test('the server refuses an amount outside integer cents and bounds', async ({ page }) => {
		for (const cents of ['10.00', '99', '10001']) {
			await page.goto(SIMULATOR);
			await page.getByLabel(/Amount in euro cents/).fill(cents);
			await page.getByRole('button', { name: /^Contribute/ }).click();
			await expect(page.getByRole('alert')).toBeVisible();
		}
	});
});
