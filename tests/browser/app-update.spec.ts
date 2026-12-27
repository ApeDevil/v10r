import { expect, type Page, test } from '@playwright/test';
import { nextRelease, openRelease, openTab, type Release, reloadOffer } from './next-release.ts';

/** A new build meets open tabs, with the real service worker. Needs a production build: `docs/blueprint/testing/strategy.md`. */

const FORM = '/showcases/forms/advanced/draft';
const WORK = 'Ten minutes of work.';

const message = (page: Page) => page.getByLabel('Message');

let site: Release;
test.beforeEach(async ({ baseURL, context }) => {
	site = await openRelease(baseURL ?? '');
	await context.addCookies([{ name: 'v10r_consent', value: 'necessary', url: site.origin }]);
});
test.afterEach(() => site.close());

const refuseDrafts = (page: Page) =>
	page.addInitScript(() => {
		const { setItem } = Storage.prototype;
		Storage.prototype.setItem = function (key, value) {
			if (value.includes('Ten minutes')) throw new DOMException('full', 'QuotaExceededError');
			setItem.call(this, key, value);
		};
	});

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

test('one tab updates; a tab with typed text keeps it, and updates when its user agrees', async ({ context }) => {
	await openTab(context, `${site.origin}/impressum`).then(({ page }) => page.close());
	const editing = await openTab(context, site.origin + FORM);
	await write(editing.page);
	const reading = await openTab(context, `${site.origin}/impressum`);
	await nextRelease(site, reading.page);

	await reloadOffer(reading.page).click();
	await expect.poll(reading.sameDocument).toBe(false);
	expect(reading.questions).toEqual([]);

	await expect(reloadOffer(editing.page)).toBeVisible();
	expect(await editing.sameDocument()).toBe(true);
	await expect(message(editing.page)).toHaveValue(WORK);
	expect(editing.questions).toEqual([]);

	await reloadOffer(editing.page).click();
	await expect.poll(() => editing.questions).toEqual(['confirm']);
	expect(await editing.sameDocument()).toBe(true);
	await expect(reloadOffer(editing.page)).toHaveCount(1);
	editing.answers(true);
	await reloadOffer(editing.page).click();
	await expect.poll(editing.sameDocument).toBe(false);
	expect(editing.questions).toEqual(['confirm', 'confirm']);
});

test('an editor whose save failed is asked about once, and a link still leaves through its own guard', async ({
	context,
}) => {
	await openTab(context, `${site.origin}/impressum`).then(({ page }) => page.close());
	const { page, questions, answers, sameDocument } = await openTab(context, site.origin + FORM, refuseDrafts);
	await write(page);
	await nextRelease(site, page);

	const away = page.locator('a[href="/showcases/forms"]').first();
	await away.click();
	await expect.poll(() => questions).toEqual(['confirm']);
	await page.clock.runFor(1000);
	expect(await sameDocument()).toBe(true);
	await expect(message(page)).toHaveValue(WORK);

	answers(true);
	await reloadOffer(page).click();
	await page.clock.runFor(1000);
	await expect.poll(sameDocument).toBe(false);
	expect(questions).toEqual(['confirm', 'confirm']);
});

test('a clean page takes the update along with the next link', async ({ context }) => {
	await openTab(context, `${site.origin}/impressum`).then(({ page }) => page.close());
	const { page, questions, sameDocument } = await openTab(context, `${site.origin}/impressum`);
	await nextRelease(site, page);
	await page.locator('a[href="/privacy"]').first().click();
	await page.clock.runFor(1000);
	await expect(page).toHaveURL(/\/privacy$/);
	await expect.poll(sameDocument).toBe(false);
	expect(questions).toEqual([]);
});
