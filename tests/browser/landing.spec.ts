import { expect, test } from '@playwright/test';

/**
 * The landing page's gateways (#155): the engineering disciplines come right after the hero, each a
 * single link to its canonical page; the showcases are summarised in their five directions; the
 * stack stays further down. They are drawn in the build, so they work before and without script.
 */

const DISCIPLINES = ['/ontology', '/code-garden', '/ced', '/scalability', '/assurance'];

for (const locale of ['', '/de', '/ru']) {
	test(`gateways link to the canonical discipline pages (${locale || '/en'})`, async ({ page }) => {
		await page.goto(locale || '/');
		const gateways = page.locator('.home-disciplines a.gw-card');
		await expect(gateways).toHaveCount(DISCIPLINES.length);
		for (const [i, path] of DISCIPLINES.entries()) {
			await expect(gateways.nth(i)).toHaveAttribute('href', `${locale}${path}`);
		}
		const order = await page.evaluate(() =>
			['.hero', '.home-disciplines', '.home-showcases', '.instances', '.home-taxonomy'].map(
				(selector) => document.querySelector(selector)?.getBoundingClientRect().top ?? -1,
			),
		);
		expect(order.every((top, i) => top >= 0 && (i === 0 || top > order[i - 1]))).toBe(true);
	});
}

test('a gateway opens its discipline from the keyboard', async ({ page }) => {
	await page.goto('/');
	const gateway = page.locator('.home-disciplines a.gw-card').first();
	await gateway.focus();
	await expect(gateway).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(/\/ontology$/);
});

test('the gateways and showcases fit a phone without sideways scrolling', async ({ browser }) => {
	const context = await browser.newContext({ viewport: { width: 360, height: 780 }, hasTouch: true });
	const page = await context.newPage();
	await page.goto('/');
	await expect(page.locator('.home-disciplines a.gw-card')).toHaveCount(DISCIPLINES.length);
	const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
	expect(overflow).toBeLessThanOrEqual(0);
	const box = await page.locator('.home-showcases .sc-link').first().boundingBox();
	expect(box?.height).toBeGreaterThanOrEqual(44);
	await context.close();
});

test('the gateways are drawn without script', async ({ browser }) => {
	const context = await browser.newContext({ javaScriptEnabled: false });
	const page = await context.newPage();
	await page.goto('/');
	await expect(page.locator('.home-disciplines a.gw-card')).toHaveCount(DISCIPLINES.length);
	await expect(page.locator('.home-showcases .sc-direction')).toHaveCount(5);
	await expect(page.locator('.home-taxonomy .tx-zone')).toHaveCount(6);
	await context.close();
});
