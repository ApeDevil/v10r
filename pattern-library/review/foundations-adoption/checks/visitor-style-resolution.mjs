import { contrast, expect, runChecks, shownColors } from './harness.mjs';

const palette = (html) => /<html[^>]*\bdata-palette="([^"]*)"/.exec(html)?.[1];
const cookies = (response) =>
	response.headers
		.getSetCookie()
		.map((line) => line.split(';')[0])
		.join('; ');
const onPage = (page) => page.evaluate(() => document.documentElement.dataset.palette);
const paint = (page) =>
	page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--color-primary').trim());

await runChecks('visitor-style-resolution', ({ success, failure }) => {
	success('a first visit gets a palette in the HTML and keeps it', async ({ get }) => {
		const first = await get('/');
		const chosen = palette(await first.text());
		expect(chosen, 'no data-palette in the server HTML');
		for (let visit = 0; visit < 5; visit++) {
			const again = palette(await (await get('/', { headers: { cookie: cookies(first) } })).text());
			expect(again === chosen, `changed from ${chosen} to ${again}`);
		}
	});
	success('different visitors get different palettes', async ({ get }) => {
		const seen = new Set();
		for (let visit = 0; visit < 25; visit++) seen.add(palette(await (await get('/')).text()));
		expect(seen.size >= 2, `only ${[...seen]}`);
	});
	success('Randomize changes the palette and a reload keeps it', async ({ open }) => {
		const page = await open('/');
		const before = await onPage(page);
		await page.getByRole('button', { name: 'Randomize' }).click();
		await page.waitForTimeout(500);
		const after = await onPage(page);
		expect(after && after !== before, `still ${after}`);
		await page.reload();
		expect((await onPage(page)) === after, 'the reload lost it');
	});
	success('picking one of at least four palettes repaints and is remembered', async ({ open }) => {
		const page = await open('/');
		const choices = page.getByRole('radiogroup', { name: 'Palette' }).getByRole('radio');
		expect((await choices.count()) >= 4, `${await choices.count()} choices`);
		const colors = new Set();
		for (let index = 0; index < (await choices.count()); index++) {
			await choices.nth(index).check({ force: true });
			await page.waitForTimeout(250);
			colors.add(await paint(page));
		}
		expect(colors.size === (await choices.count()), 'two palettes look the same');
		const last = await onPage(page);
		await page.reload();
		expect((await onPage(page)) === last, 'the pick was lost');
	});
	success('every palette keeps 4.5:1 in light and dark, and the theme leaves the palette alone', async ({ open }) => {
		for (const colorScheme of ['light', 'dark']) {
			const page = await open('/', { colorScheme });
			const choices = page.getByRole('radiogroup', { name: 'Palette' }).getByRole('radio');
			expect((await choices.count()) >= 4, 'no palettes to judge');
			for (let index = 0; index < (await choices.count()); index++) {
				await choices.nth(index).check({ force: true });
				await page.waitForTimeout(400);
				for (const selector of ['p', 'button:has-text("Randomize")']) {
					const { text, ground } = await shownColors(page, selector);
					const ratio = contrast(text, ground);
					expect(ratio >= 4.5, `${colorScheme} ${await onPage(page)} ${selector} ${ratio.toFixed(2)}`);
				}
			}
			const before = await onPage(page);
			await page.emulateMedia({ colorScheme: colorScheme === 'light' ? 'dark' : 'light' });
			await page.waitForTimeout(100);
			expect((await onPage(page)) === before, 'the theme changed the palette');
		}
	});
	failure('a broken or hostile cookie falls back to a known palette', async ({ get, open }) => {
		const page = await open('/');
		const known = await page
			.getByRole('radiogroup', { name: 'Palette' })
			.getByRole('radio')
			.evaluateAll((all) => all.map((radio) => radio.value));
		const [name] = cookies(await get('/')).split('=');
		for (const value of [
			'',
			'%',
			'%7Bbroken',
			encodeURIComponent('{"pid":"NOPE","tid":"x","rid":"y","v":1}'),
			encodeURIComponent('"><script>alert(1)</script>'),
			'__proto__',
			'constructor',
		]) {
			const response = await get('/', { headers: { cookie: `${name}=${value}` } });
			const html = await response.text();
			expect(response.status === 200, `${value} ${response.status}`);
			expect(known.includes(palette(html)), `${value} gave ${palette(html)}`);
			expect(!html.includes('<script>alert(1)'), 'the cookie reached the markup');
		}
	});
	failure('the machine endpoint sets no cookie', async ({ get }) => {
		const response = await get('/robots.txt');
		expect(response.status === 200, `status ${response.status}`);
		expect(response.headers.getSetCookie().length === 0, 'robots.txt sets a cookie');
	});
	failure('without scripts the palette is still painted', async ({ open }) => {
		const page = await open('/', { javaScriptEnabled: false });
		expect(await page.locator('html[data-palette]').count(), 'no palette');
	});
	failure('a refused save puts the previous palette back', async ({ open }) => {
		const page = await open('/');
		const before = await onPage(page);
		await page.route('**/*', (route) =>
			route.request().method() === 'POST' ? route.fulfill({ status: 500, body: '{}' }) : route.continue(),
		);
		await page.getByRole('button', { name: 'Randomize' }).click();
		await page.waitForTimeout(600);
		expect((await onPage(page)) === before, 'the page shows a palette the server never stored');
	});
});
