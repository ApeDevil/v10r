import { createServer, request as forward } from 'node:http';
import type { AddressInfo } from 'node:net';
import { type BrowserContext, expect, type Page, test } from '@playwright/test';

/** A new build meets open tabs, with the real service worker. Needs a production build: `docs/blueprint/testing/strategy.md`. */

const FORM = '/showcases/forms/advanced/draft';
const WORK = 'Ten minutes of work.';
const HOUR = 60 * 60 * 1000;

const message = (page: Page) => page.getByLabel('Message');
const reload = (page: Page) => page.getByRole('button', { name: 'Reload', exact: true });

/** The build under test behind an address where a newer release can appear. */
async function openRelease(baseURL: string) {
	let released = false;
	const target = new URL(baseURL);
	const server = createServer((incoming, outgoing) => {
		if (released && incoming.url === '/_app/version.json') {
			outgoing.setHeader('content-type', 'application/json');
			return outgoing.end('{"version":"next"}');
		}
		const headers = { ...incoming.headers, 'accept-encoding': 'identity' };
		const onward = forward(
			{ host: target.hostname, port: target.port, path: incoming.url, method: incoming.method, headers },
			(answer) => {
				const newWorker = released && incoming.url === '/service-worker.js';
				const { 'content-length': length, ...rest } = answer.headers;
				outgoing.writeHead(answer.statusCode ?? 502, newWorker ? rest : answer.headers);
				answer.on('end', () => outgoing.end(newWorker ? '\n// next' : undefined));
				answer.pipe(outgoing, { end: false });
			},
		);
		onward.on('error', () => outgoing.destroy());
		incoming.pipe(onward);
	});
	await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve));
	return {
		origin: `http://localhost:${(server.address() as AddressInfo).port}`,
		release: () => {
			released = true;
		},
		close: () => server.close(),
	};
}

let site: Awaited<ReturnType<typeof openRelease>>;
test.beforeEach(async ({ baseURL, context }) => {
	site = await openRelease(baseURL ?? '');
	await context.addCookies([{ name: 'v10r_consent', value: 'necessary', url: site.origin }]);
});
test.afterEach(() => site.close());

async function openTab(context: BrowserContext, path: string, { refuseDrafts = false } = {}) {
	const page = await context.newPage();
	const questions: string[] = [];
	let answer = false;
	page.on('dialog', async (dialog) => {
		questions.push(dialog.type());
		await (answer ? dialog.accept() : dialog.dismiss());
	});
	if (refuseDrafts)
		await page.addInitScript(() => {
			const { setItem } = Storage.prototype;
			Storage.prototype.setItem = function (key, value) {
				if (value.includes('Ten minutes')) throw new DOMException('full', 'QuotaExceededError');
				setItem.call(this, key, value);
			};
		});
	await page.clock.install();
	await page.goto(site.origin + path);
	await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
	await page.evaluate(() => Object.assign(window, { firstDocument: true }));
	return {
		page,
		questions,
		answers: (value: boolean) => {
			answer = value;
		},
		sameDocument: () => page.evaluate(() => 'firstDocument' in window).catch(() => false),
	};
}

async function write(page: Page) {
	await expect(async () => {
		await message(page).fill('');
		await message(page).fill(WORK);
		await expect(page.getByText(/Draft kept in this browser|refused to keep a draft/i).first()).toBeVisible({
			timeout: 700,
		});
	}).toPass();
	await message(page).blur();
}

/** The release is out, its worker waits, and the tab has been open long enough to be told. */
async function nextRelease(page: Page) {
	site.release();
	await page.evaluate(async () => {
		const registration = await navigator.serviceWorker.ready;
		await registration.update();
	});
	await page.waitForFunction(async () => (await navigator.serviceWorker.getRegistration())?.waiting);
	await page.clock.runFor(6 * 60 * 1000);
	await expect(async () => {
		await page.clock.fastForward(HOUR);
		await expect(reload(page)).toBeVisible({ timeout: 500 });
	}).toPass();
}

test('one tab updates; a tab with typed text keeps it, and updates when its user agrees', async ({ context }) => {
	await openTab(context, '/impressum').then(({ page }) => page.close());
	const editing = await openTab(context, FORM);
	await write(editing.page);
	const reading = await openTab(context, '/impressum');
	await nextRelease(reading.page);

	await reload(reading.page).click();
	await expect.poll(reading.sameDocument).toBe(false);
	expect(reading.questions).toEqual([]);

	await expect(reload(editing.page)).toBeVisible();
	expect(await editing.sameDocument()).toBe(true);
	await expect(message(editing.page)).toHaveValue(WORK);
	expect(editing.questions).toEqual([]);

	await reload(editing.page).click();
	await expect.poll(() => editing.questions).toEqual(['confirm']);
	expect(await editing.sameDocument()).toBe(true);
	await expect(reload(editing.page)).toHaveCount(1);
	editing.answers(true);
	await reload(editing.page).click();
	await expect.poll(editing.sameDocument).toBe(false);
	expect(editing.questions).toEqual(['confirm', 'confirm']);
});

test('an editor whose save failed is asked about once, and a link still leaves through its own guard', async ({
	context,
}) => {
	await openTab(context, '/impressum').then(({ page }) => page.close());
	const { page, questions, answers, sameDocument } = await openTab(context, FORM, { refuseDrafts: true });
	await write(page);
	await nextRelease(page);

	const away = page.locator('a[href="/showcases/forms"]').first();
	await away.click();
	await expect.poll(() => questions).toEqual(['confirm']);
	await page.clock.runFor(1000);
	expect(await sameDocument()).toBe(true);
	await expect(message(page)).toHaveValue(WORK);

	answers(true);
	await reload(page).click();
	await page.clock.runFor(1000);
	await expect.poll(sameDocument).toBe(false);
	expect(questions).toEqual(['confirm', 'confirm']);
});

test('a clean page takes the update along with the next link', async ({ context }) => {
	await openTab(context, '/impressum').then(({ page }) => page.close());
	const { page, questions, sameDocument } = await openTab(context, '/impressum');
	await nextRelease(page);
	await page.locator('a[href="/privacy"]').first().click();
	await page.clock.runFor(1000);
	await expect(page).toHaveURL(/\/privacy$/);
	await expect.poll(sameDocument).toBe(false);
	expect(questions).toEqual([]);
});
