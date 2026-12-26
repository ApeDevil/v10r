import { type BrowserContext, expect, type Page, test } from '@playwright/test';

const RENDERED = '/showcases/forms/basics/contact';
const FILE = '/cost-efficiency';

async function openWithLinks(page: Page): Promise<string[]> {
	const dataRequests: string[] = [];
	page.on('request', (request) => {
		const url = new URL(request.url());
		if (url.pathname.endsWith('/__data.json')) dataRequests.push(url.pathname.slice(0, -'/__data.json'.length) || '/');
	});
	await page.goto('/workflows');
	await page.waitForLoadState('networkidle');
	await page.evaluate(
		(hrefs) => {
			const list = document.createElement('nav');
			list.id = 'preload-probe';
			for (const href of hrefs) {
				const link = document.createElement('a');
				link.href = href;
				link.textContent = href;
				link.style.display = 'block';
				link.style.padding = '12px';
				list.append(link);
			}
			document.querySelector('main')?.prepend(list);
		},
		['/blog', RENDERED, FILE],
	);
	return dataRequests;
}

const probe = (page: Page, href: string) => page.locator(`#preload-probe a[href="${href}"]`);

async function rest(page: Page, href: string) {
	const box = await probe(page, href).boundingBox();
	if (!box) throw new Error(`${href} is not on screen`);
	await page.mouse.move(box.x + 4, box.y + box.height / 2);
	await page.mouse.move(box.x + 8, box.y + box.height / 2);
	await page.waitForTimeout(600);
}

test('hovering a link into a rendered page fetches no data; a file page still preloads', async ({ page }) => {
	const dataRequests = await openWithLinks(page);
	await rest(page, '/blog');
	await rest(page, RENDERED);
	expect(dataRequests).toEqual([]);
	await expect(probe(page, '/blog')).toHaveAttribute('data-sveltekit-preload-code', 'hover');
	await rest(page, FILE);
	expect(dataRequests).toEqual([FILE]);
});

test('a click on a rendered link loads its data once, on navigation', async ({ page }) => {
	const dataRequests = await openWithLinks(page);
	await rest(page, RENDERED);
	await probe(page, RENDERED).click();
	await expect(page).toHaveURL(new RegExp(`${RENDERED}$`));
	await expect(page.locator('main form')).toBeVisible();
	expect(dataRequests).toEqual([RENDERED]);
});

test('a press dragged off the link before release fetches nothing', async ({ page }) => {
	const dataRequests = await openWithLinks(page);
	await rest(page, RENDERED);
	await page.mouse.down();
	await page.mouse.move(5, 5, { steps: 4 });
	await page.mouse.up();
	await page.waitForTimeout(600);
	expect(dataRequests).toEqual([]);
	expect(new URL(page.url()).pathname).toBe('/workflows');
});

test('the keyboard opens a rendered link', async ({ page }) => {
	const dataRequests = await openWithLinks(page);
	await probe(page, RENDERED).focus();
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(new RegExp(`${RENDERED}$`));
	expect(dataRequests).toEqual([RENDERED]);
});

test.describe('touch', () => {
	let context: BrowserContext;
	test.beforeEach(async ({ browser }) => {
		context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
	});
	test.afterEach(() => context.close());

	test('a touch that only starts a scroll fetches nothing; a tap navigates', async () => {
		const page = await context.newPage();
		const dataRequests = await openWithLinks(page);
		await probe(page, RENDERED).dispatchEvent('touchstart', { touches: [], bubbles: true });
		await page.waitForTimeout(600);
		expect(dataRequests).toEqual([]);
		await probe(page, RENDERED).tap();
		await expect(page).toHaveURL(new RegExp(`${RENDERED}$`));
		expect(dataRequests).toEqual([RENDERED]);
	});
});

test('without JavaScript a rendered link is a plain link', async ({ browser }) => {
	const context = await browser.newContext({ javaScriptEnabled: false });
	const page = await context.newPage();
	await page.goto('/showcases/forms');
	await page.locator(`main a[href$="${RENDERED}"]`).first().click();
	await expect(page).toHaveURL(new RegExp(`${RENDERED}$`));
	await expect(page.locator('main form')).toBeVisible();
	await context.close();
});

async function follow(page: Page, href: string) {
	await probe(page, href).evaluate((link: HTMLAnchorElement) => {
		document.body.append(link.closest('#preload-probe') as Node);
		link.click();
	});
	await expect(page).toHaveURL(new RegExp(`${href}$`));
	await page.waitForLoadState('networkidle');
}

const fromNetwork = (page: Page, href: string) =>
	page.evaluate((path) => {
		const entries = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
		return entries.filter(
			({ name, transferSize }) => new URL(name).pathname === `${path}/__data.json` && transferSize > 0,
		).length;
	}, href);

test.describe('returning to a page', () => {
	test('back, forward and the keyboard download a file page once', async ({ page }) => {
		await openWithLinks(page);
		await follow(page, FILE);
		const heading = page.locator('#main-content h1');
		const title = await heading.first().textContent();
		await page.goBack();
		await expect(page).toHaveURL(/\/workflows$/);
		await expect(heading.first()).not.toHaveText(title ?? '');
		await page.goForward();
		await expect(heading.first()).toHaveText(title ?? '');
		await page.goBack();
		await expect(heading.first()).not.toHaveText(title ?? '');
		await probe(page, FILE).focus();
		await page.keyboard.press('Enter');
		await expect(heading.first()).toHaveText(title ?? '');
		expect(await fromNetwork(page, FILE)).toBe(1);
	});

	test('a rendered page is asked for again on every return', async ({ page }) => {
		await openWithLinks(page);
		await follow(page, RENDERED);
		await page.goBack();
		await expect(page).toHaveURL(/\/workflows$/);
		await page.goForward();
		await expect(page.locator('main form')).toBeVisible();
		expect(await fromNetwork(page, RENDERED)).toBe(2);
	});

	test('back restores the scroll position without a request', async ({ page }) => {
		await openWithLinks(page);
		await follow(page, FILE);
		await page.evaluate(() => scrollTo(0, 600));
		await probe(page, RENDERED).evaluate((link: HTMLAnchorElement) => link.click());
		await expect(page.locator('main form')).toBeVisible();
		await page.goBack();
		await expect.poll(() => page.evaluate(() => scrollY)).toBe(600);
		expect(await fromNetwork(page, FILE)).toBe(1);
	});
});

test('a second choice made while the first still loads wins', async ({ page }) => {
	await openWithLinks(page);
	await page.route(/\/cost-efficiency\/__data\.json/, async (route) => {
		await new Promise((done) => setTimeout(done, 800));
		await route.continue();
	});
	await probe(page, FILE).evaluate((link: HTMLAnchorElement) => link.click());
	await probe(page, RENDERED).evaluate((link: HTMLAnchorElement) => link.click());
	await expect(page.locator('main form')).toBeVisible();
	await page.waitForTimeout(1200);
	await expect(page).toHaveURL(new RegExp(`${RENDERED}$`));
	await expect(page.locator('main form')).toBeVisible();
});

test('on a slow connection a pointer resting on a link fetches nothing; the press does', async ({ page }) => {
	await page.addInitScript(() => {
		Object.defineProperty(navigator, 'connection', { value: { effectiveType: '2g', saveData: false } });
	});
	const dataRequests = await openWithLinks(page);
	await rest(page, FILE);
	expect(dataRequests).toEqual([]);
	await expect(probe(page, FILE)).toHaveAttribute('data-sveltekit-preload-code', 'tap');
	await page.mouse.down();
	await expect.poll(() => dataRequests).toEqual([FILE]);
	await page.mouse.up();
	await expect(page).toHaveURL(new RegExp(`${FILE}$`));
	expect(dataRequests).toEqual([FILE]);
});
