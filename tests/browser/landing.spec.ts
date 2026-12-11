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
			['.hero', '.emergence', '.home-disciplines', '.home-showcases', '.instances', '.home-taxonomy'].map(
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

/**
 * The spatial narrative between the hero and the gateways (#156): every chapter and its still
 * picture are in the document; script pins one moving picture once the narrative comes near, and
 * scrolling drives it both ways through the same frames.
 */
const CHAPTERS = 5;

async function readTo(page: import('@playwright/test').Page, chapter: number) {
	await page.evaluate((index) => {
		const item = document.querySelectorAll('[data-emergence-chapter]')[index] as HTMLElement;
		const box = item.getBoundingClientRect();
		const stage = document.querySelector('[data-emergence-stage]') as HTMLElement;
		const beside = matchMedia('(min-width: 60rem)').matches;
		const top = beside || stage.hidden ? 0 : stage.getBoundingClientRect().height;
		const line = beside ? window.innerHeight * 0.5 : top + (window.innerHeight - top) * 0.4;
		window.scrollBy(0, box.top + box.height / 2 - line);
	}, chapter);
}

test('the narrative moves with the scroll and back, ending in the gateway drawings', async ({ page }) => {
	await page.goto('/');
	const narrative = page.locator('[data-emergence]');
	await narrative.scrollIntoViewIfNeeded();
	await expect(narrative).toHaveClass(/moving/);
	const stage = page.locator('[data-emergence-stage]');
	await expect(stage).toBeVisible();
	await expect(page.locator('[data-emergence-chapter] .em-still').first()).toBeHidden();

	const node = stage.locator('circle').first();
	await readTo(page, 0);
	await expect(page.locator('[data-emergence-link]').first()).toHaveAttribute('aria-current', 'step');
	const start = await node.getAttribute('cx');

	await readTo(page, CHAPTERS - 1);
	await readTo(page, CHAPTERS - 1);
	await expect(page.locator('[data-emergence-link]').last()).toHaveAttribute('aria-current', 'step');
	await expect(stage.locator('[data-emergence-plates]')).toHaveCSS('opacity', '1');
	await expect(stage.locator('.gw-plate')).toHaveCount(5);
	await expect(stage).toHaveAttribute('aria-label', /.+/);

	await readTo(page, 0);
	await readTo(page, 0);
	await expect(page.locator('[data-emergence-link]').first()).toHaveAttribute('aria-current', 'step');
	await expect(node).toHaveAttribute('cx', start ?? '');
	await expect(stage.locator('[data-emergence-plates]')).toHaveCSS('opacity', '0');
});

test('the narrative can be skipped straight to the disciplines', async ({ page }) => {
	await page.goto('/');
	const skip = page.locator('.em-skip');
	await expect(skip).toHaveAttribute('href', '#home-disciplines-title');
	await skip.focus();
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(/#home-disciplines-title$/);
	await expect(page.locator('#home-disciplines-title')).toBeInViewport();
});

for (const [name, options] of [
	['without script', { javaScriptEnabled: false }],
	['under reduced motion', { reducedMotion: 'reduce' as const }],
] as const) {
	test(`the narrative reads as still pictures ${name}`, async ({ browser }) => {
		const context = await browser.newContext(options);
		const page = await context.newPage();
		await page.goto('/');
		const narrative = page.locator('[data-emergence]');
		await narrative.scrollIntoViewIfNeeded();
		await page.waitForTimeout(500);
		await expect(narrative).not.toHaveClass(/moving/);
		await expect(page.locator('[data-emergence-stage]')).toBeHidden();
		await expect(page.locator('[data-emergence-chapter] [role="img"]')).toHaveCount(CHAPTERS);
		await expect(page.locator('[data-emergence-chapter] .em-still').first()).toBeVisible();
		await expect(page.locator('[data-emergence-chapter]').last().locator('.gw-plate')).toHaveCount(5);
		await context.close();
	});
}

test('the moving narrative fits a phone without sideways scrolling', async ({ browser }) => {
	const context = await browser.newContext({ viewport: { width: 360, height: 780 }, hasTouch: true });
	const page = await context.newPage();
	await page.goto('/');
	const narrative = page.locator('[data-emergence]');
	await narrative.scrollIntoViewIfNeeded();
	await expect(narrative).toHaveClass(/moving/);
	const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
	expect(overflow).toBeLessThanOrEqual(0);
	const box = await page.locator('[data-emergence-link]').first().boundingBox();
	expect(box?.height).toBeGreaterThanOrEqual(44);
	await context.close();
});
