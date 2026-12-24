import { expect, runChecks } from './harness.mjs';

const PHONE = { viewport: { width: 390, height: 800 }, hasTouch: true };
const TABLET = { viewport: { width: 900, height: 800 } };
const trigger = (page) => page.getByRole('button', { name: /menu|navigation/i }).first();
const width = (page) =>
	page
		.locator('nav:visible')
		.first()
		.evaluate((nav) => nav.getBoundingClientRect().width);
const focusInDialog = (page) =>
	page.evaluate(() => Boolean(document.activeElement?.closest('[role="dialog"], dialog')));

await runChecks('app-shell-layout', ({ success, failure }) => {
	success('every page carries navigation, one main and a footer, and no global header', async ({ open }) => {
		for (const path of ['/', '/reports', '/settings']) {
			const page = await open(path);
			expect((await page.locator('nav:visible').count()) >= 1, `${path}: no visible nav`);
			expect((await page.locator('main').count()) === 1, `${path}: not exactly one main`);
			expect(await page.locator('footer').first().isVisible(), `${path}: no footer`);
			expect((await page.getByRole('banner').count()) === 0, `${path}: a global header exists`);
		}
	});
	success('the first Tab reaches a skip link that moves focus to main', async ({ open }) => {
		const page = await open('/reports');
		await page.keyboard.press('Tab');
		expect(
			/skip/i.test(await page.evaluate(() => document.activeElement?.textContent ?? '')),
			'first stop is not a skip link',
		);
		await page.keyboard.press('Enter');
		await page.waitForTimeout(200);
		expect(await page.evaluate(() => Boolean(document.activeElement?.closest('main'))), 'focus is not in main');
	});
	success('the current page is marked in the navigation', async ({ open }) => {
		const page = await open('/reports');
		const current = await page.locator('nav [aria-current="page"]').first().getAttribute('href');
		expect(current?.endsWith('/reports'), `aria-current on ${current}`);
	});
	success('on a phone the drawer opens, traps focus and gives it back on Escape', async ({ open }) => {
		const page = await open('/', PHONE);
		expect((await page.locator('[role="dialog"]:visible, dialog[open]').count()) === 0, 'drawer is open at first');
		await trigger(page).focus();
		await page.keyboard.press('Enter');
		await page.waitForTimeout(500);
		expect(await focusInDialog(page), 'focus did not move into the drawer');
		for (let stop = 0; stop < 12; stop++) {
			await page.keyboard.press('Tab');
			expect(await focusInDialog(page), `Tab ${stop + 1} left the drawer`);
		}
		await page.keyboard.press('Escape');
		await page.waitForTimeout(500);
		expect(!(await focusInDialog(page)), 'drawer still holds focus');
		expect(
			/menu|navigation/i.test(
				await page.evaluate(
					() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? '',
				),
			),
			'focus did not return to the trigger',
		);
	});
	success('choosing a page in the drawer closes it', async ({ open }) => {
		const page = await open('/', PHONE);
		await trigger(page).click();
		await page.waitForTimeout(400);
		await page.locator('[role="dialog"] a[href$="/reports"], dialog a[href$="/reports"]').first().click();
		await page.waitForURL('**/reports');
		await page.waitForTimeout(500);
		expect((await page.locator('[role="dialog"]:visible, dialog[open]').count()) === 0, 'drawer stayed open');
	});
	success('on a tablet the rail expands by click', async ({ open }) => {
		const page = await open('/', TABLET);
		const before = await width(page);
		await trigger(page).click();
		await page.waitForTimeout(500);
		expect((await width(page)) > before + 40, `rail stayed ${before}px`);
	});
	success('a pinned sidebar is wide in the first paint after a reload', async ({ open }) => {
		const page = await open('/');
		const before = await width(page);
		await page.getByRole('button', { name: /pin/i }).first().click();
		await page.mouse.move(900, 500);
		await page.waitForTimeout(500);
		expect((await width(page)) > before + 40, 'pinning did not keep it wide');
		await page.context().route('**/*.js', (route) => route.abort());
		await page.reload();
		expect((await width(page)) > before + 40, 'it is narrow until scripts run');
	});
	failure('without scripts the content and the navigation links are there', async ({ open }) => {
		const page = await open('/reports', { ...PHONE, javaScriptEnabled: false });
		expect(await page.locator('main h1').isVisible(), 'no heading');
		expect((await page.locator('a[href$="/settings"]').count()) > 0, 'no link to another page');
	});
	failure('broken stored state still renders a working shell', async ({ open }) => {
		const page = await open('/');
		await page.getByRole('button', { name: /pin/i }).first().click();
		await page.waitForTimeout(200);
		const cookies = await page.context().cookies();
		await page.context().addCookies(cookies.map((cookie) => ({ ...cookie, value: '%7B"broken' })));
		await page.evaluate(() => {
			for (const key of Object.keys(localStorage)) localStorage.setItem(key, '{"broken');
		});
		const errors = [];
		page.on('pageerror', (error) => errors.push(error.message));
		const response = await page.reload();
		await page.waitForTimeout(300);
		expect(response.status() === 200 && errors.length === 0, `status ${response.status()}, errors ${errors}`);
		expect(await page.locator('main h1').isVisible(), 'no content');
	});
	failure('no viewport scrolls sideways and an unknown page keeps the shell', async ({ open }) => {
		for (const size of [320, 390, 768, 1023, 1280]) {
			const page = await open('/reports', { viewport: { width: size, height: 700 } });
			const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
			expect(over <= 0, `${size}px overflows by ${over}`);
		}
		const page = await open('/nowhere');
		expect((await page.locator('nav:visible').count()) > 0, 'the 404 page lost the navigation');
	});
});
