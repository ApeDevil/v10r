import { expect, runChecks } from './harness.mjs';

const lang = async (response) => /<html[^>]*\blang="([^"]*)"/.exec(await response.text())?.[1];

await runChecks('locale-routing', ({ success, failure }) => {
	success('the base language has no prefix and the others do', async ({ get }) => {
		for (const [path, expected] of [
			['/', 'en'],
			['/about', 'en'],
			['/de', 'de'],
			['/de/about', 'de'],
			['/fr/about', 'fr'],
		]) {
			const response = await get(path);
			expect(response.status === 200, `${path} ${response.status}`);
			const found = await lang(response);
			expect(found === expected, `${path} has lang ${found}`);
		}
	});
	success('the words change with the language', async ({ get }) => {
		const words = await Promise.all(
			['/about', '/de/about', '/fr/about'].map(
				async (path) => /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(await (await get(path)).text())?.[1],
			),
		);
		expect(new Set(words).size === 3, `headings ${words}`);
	});
	success('/en and /en/about answer 308 to the address without the prefix, query kept', async ({ get, origin }) => {
		for (const [from, to] of [
			['/en', '/'],
			['/en/about?x=1', '/about?x=1'],
		]) {
			const response = await get(from);
			const target = new URL(response.headers.get('location') ?? 'none:', origin);
			expect(
				response.status === 308 && target.origin === origin && target.pathname + target.search === to,
				`${from} ${response.status} ${target}`,
			);
		}
		const slashed = await fetch(`${origin}/en/`);
		expect(slashed.url === `${origin}/`, `/en/ ends at ${slashed.url}`);
	});
	success('links keep the language and the browser stays in it', async ({ open }) => {
		const page = await open('/de');
		await page.locator('a[href="/de/about"]').first().click();
		await page.waitForURL('**/de/about');
		expect((await page.evaluate(() => document.documentElement.lang)) === 'de', 'lang changed');
	});
	success('switching the language changes words, address and lang', async ({ open }) => {
		const page = await open('/about');
		const before = await page.locator('h1').innerText();
		await page.getByRole('link', { name: 'Deutsch' }).click();
		await page.waitForURL('**/de/about');
		await page.waitForTimeout(300);
		expect((await page.locator('h1').innerText()) !== before, 'the heading did not change');
		expect((await page.evaluate(() => document.documentElement.lang)) === 'de', 'html lang is stale');
	});
	failure('an unknown language or page is a 404, not a page', async ({ get }) => {
		for (const path of ['/xx/about', '/DE/about', '/de-DE/about', '/about/about', '/de/nowhere', '/en/nowhere']) {
			let response = await get(path);
			if (response.status === 308) response = await get(new URL(response.headers.get('location'), 'http://x').pathname);
			expect(response.status === 404, `${path} ${response.status}`);
		}
	});
	failure('the redirect cannot leave the site', async ({ get, origin }) => {
		for (const path of ['/en//evil.example', '/en/%2F%2Fevil.example', '/en/\\evil.example', '/en/%5Cevil.example']) {
			const response = await get(path);
			const location = response.headers.get('location');
			if (location) expect(new URL(location, origin).origin === origin, `${path} goes to ${location}`);
		}
	});
	failure('an encoded prefix never shows one language under the address of another', async ({ get }) => {
		for (const [path, expected] of [
			['/%64e/about', 'de'],
			['/f%72/about', 'fr'],
		]) {
			const response = await get(path);
			if (response.status === 200) expect((await lang(response)) === expected, `${path} shows another language`);
		}
	});
	success('no link on the German home page points at a redirect', async ({ open, get }) => {
		const page = await open('/de');
		const paths = await page
			.locator('a[href], link[rel="alternate"][href]')
			.evaluateAll((all) => all.map((link) => new URL(link.href).pathname));
		for (const path of new Set(paths)) expect((await get(path)).status === 200, `${path} is not a direct address`);
	});
	success('a page names itself and all its languages with absolute addresses', async ({ open, origin }) => {
		const page = await open('/de/about');
		const named = await page
			.locator('link[rel="canonical"], link[rel="alternate"][hreflang]')
			.evaluateAll((all) => all.map((link) => `${link.hreflang || 'canonical'} ${link.getAttribute('href')}`));
		const expected = ['canonical /de/about', 'en /about', 'de /de/about', 'fr /fr/about', 'x-default /about'];
		for (const entry of expected.map((line) => line.replace(' ', ` ${origin}`)))
			expect(named.includes(entry), `missing ${entry} in ${named}`);
	});
	failure('a stored language does not override the address', async ({ get }) => {
		const cookie = 'PARAGLIDE_LOCALE=fr; locale=fr; lang=fr';
		expect((await lang(await get('/de/about', { headers: { cookie } }))) === 'de', 'the cookie won over /de');
		const response = await get('/about', { headers: { cookie } });
		expect(response.status === 200 && (await lang(response)) === 'en', 'the cookie won over the plain address');
	});
});
