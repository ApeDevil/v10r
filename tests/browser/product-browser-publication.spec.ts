import { expect, test } from '@playwright/test';

/**
 * The product browser for readers that do not run it (Phase III, connectionless): the static
 * publication (PNG pictures, markdown pages), the page's head, the sitemap, robots and llms.txt,
 * and the round an address pins. What an AI host does with these is tested by hand in the hosts
 * (docs/blueprint/experiences/connectionless-product-browser.md); this proves what we serve.
 */

const CLASS = '/showcases/3d/product-browser/heat-pump/air-to-water';

test('a class page names its class, its pictures and its text version in the HTML, without scripts', async ({
	browser,
}) => {
	const context = await browser.newContext({ javaScriptEnabled: false });
	const page = await context.newPage();
	await page.goto(CLASS);
	await expect(page.getByTestId('class-name')).toHaveText('Air-to-Water');
	await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /Air-to-Water.*functional glyph/);
	await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', new RegExp(`${CLASS}\\.png$`));
	await expect(page.locator('meta[property="og:image:alt"]')).toHaveAttribute('content', /Outdoor Monobloc, Split/);
	await expect(page.locator('link[rel="alternate"][type="text/markdown"]')).toHaveAttribute('href', `${CLASS}.md`);
	const links = page.getByTestId('publication').getByRole('link');
	await expect(links.nth(0)).toHaveAttribute('href', `${CLASS}.png`);
	await expect(links.nth(1)).toHaveAttribute('href', `${CLASS}.md`);
	const data = JSON.parse((await page.locator('script[type="application/ld+json"]').first().textContent()) ?? '{}') as {
		primaryImageOfPage?: { contentUrl: string };
		mainEntity?: { itemListElement: { image: string }[] };
	};
	expect(data.primaryImageOfPage?.contentUrl).toMatch(new RegExp(`${CLASS}\\.png$`));
	expect(data.mainEntity?.itemListElement[0].image).toMatch(/outdoor-monobloc\.glyph\.png$/);
	await context.close();
});

test('the pictures are PNG and the markdown pages link every step with its glyph picture', async ({ request }) => {
	for (const path of [`${CLASS}.png`, `${CLASS}/split.glyph.png`, '/showcases/3d/product-browser.png']) {
		const response = await request.get(path);
		expect(response.status(), path).toBe(200);
		expect(response.headers()['content-type'], path).toContain('image/png');
		expect((await response.body()).subarray(1, 4).toString(), path).toBe('PNG');
	}
	const markdown = await request.get(`${CLASS}.md`);
	expect(markdown.status()).toBe(200);
	const text = await markdown.text();
	expect(text).toContain(`![Heat pump class Air-to-Water`);
	expect(text).toContain(`${CLASS}/split.glyph.png)`);
	expect(text).toContain(`${CLASS}/split.md)`);
	expect(text).toContain('/showcases/3d/product-browser/heat-pump.md)');
	const index = await request.get('/showcases/3d/product-browser/classes.md');
	expect(await index.text()).toContain('Brine-to-Water');
});

test('an address pins a round for a reader without the session cookie, and drops it to unpin', async ({ browser }) => {
	const context = await browser.newContext();
	const page = await context.newPage();
	await page.goto(`${CLASS}?round=r0`);
	await expect(page.getByTestId('experiment-round')).toHaveAttribute('data-round', 'r0');
	await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(0);
	expect((await context.cookies()).some((cookie) => cookie.name === 'v10r_experience_round')).toBe(false);
	await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /air-to-water$/);
	await page.goto(CLASS);
	await expect(page.getByTestId('experiment-round')).toHaveCount(0);
	await context.close();
});

test('llms.txt points at the text pages of the product browser', async ({ request }) => {
	// The sitemap and robots.txt need production settings and the database: unit-tested in
	// src/routes/sitemap.xml/publication.test.ts.
	const llms = await (await request.get('/llms.txt')).text();
	expect(llms).toContain('## Heat pump product browser');
	expect(llms).toContain('/showcases/3d/product-browser/classes.md');
});

const DOCUMENT = '/showcases/3d/product-browser/experience.html';

test('the experience package document navigates the hierarchy without scripts', async ({ browser }) => {
	const context = await browser.newContext({ javaScriptEnabled: false });
	const page = await context.newPage();
	await page.goto(DOCUMENT);
	const shown = page.locator('section.state:visible');
	await expect(shown).toHaveCount(1);
	await expect(shown).toHaveAttribute('id', 'entry');
	for (const step of ['Heat Pump', 'Air-to-Water', 'Split', 'Indoor Unit']) {
		await shown.locator('.kinds a', { has: page.getByText(step, { exact: true }) }).click();
	}
	await expect(shown).toHaveAttribute('id', 'heat-pump/air-to-water/split/indoor-unit');
	await expect(shown.locator('img.glyph').first()).toHaveAttribute(
		'src',
		'heat-pump/air-to-water/split/indoor-unit.glyph.png',
	);
	await expect(shown.locator('a.continue')).toHaveAttribute(
		'href',
		'https://www.v10r.dev/showcases/3d/product-browser/heat-pump/air-to-water/split/indoor-unit',
	);
	await shown.locator('.trail a', { hasText: 'Air-to-Water' }).click();
	await expect(shown).toHaveAttribute('id', 'heat-pump/air-to-water');
	await context.close();
});

test('the experience package document turns the current glyph in 3D from its embedded models', async ({ page }) => {
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(String(error)));
	await page.goto(`${DOCUMENT}#heat-pump/air-to-water/split`);
	const section = page.locator('section.state:visible');
	await section.getByRole('button', { name: 'Turn in 3D' }).click();
	await expect(section.locator('.turn')).toHaveAttribute('data-ready', '3d');
	const canvas = section.locator('canvas');
	const before = await canvas.screenshot();
	await canvas.focus();
	for (let step = 0; step < 6; step++) await page.keyboard.press('ArrowLeft');
	expect(Buffer.compare(before, await canvas.screenshot())).not.toBe(0);
	expect(errors).toEqual([]);
});

test('the experience package files are served with their types', async ({ request }) => {
	const json = await request.get('/showcases/3d/product-browser/experience.json');
	expect(json.headers()['content-type']).toContain('application/json');
	const description = (await json.json()) as { classes: { id: string }[]; models: { url: string } };
	expect(description.classes.map((entry) => entry.id)).toContain('heat-pump/air-to-water/split/indoor-unit');
	const glb = await request.get('/showcases/3d/product-browser/glyphs.glb');
	expect(glb.status()).toBe(200);
	expect((await glb.body()).subarray(0, 4).toString()).toBe('glTF');
	const plate = await request.get('/showcases/3d/product-browser/glyph-plate.png');
	expect(plate.headers()['content-type']).toContain('image/png');
});
