import type { Page } from '@playwright/test';
import { expect, test } from './fixed-conditions.ts';
import {
	choose,
	connect,
	desk,
	files,
	keptByTheBrowser,
	mode,
	newDocument,
	openLocalDesk,
	playAccount,
	pretendFolderPicker,
	row,
	status,
	text,
	tree,
	typeName,
} from './local-desk.ts';

/** What the parts around the local Desk learn from it. Words that must stay on the device start with `secret`. */
const SECRET = /secret/i;

test.beforeEach(({ page }) => pretendFolderPicker(page));

/** Every field that takes a person's words and lets the browser keep them for autofill and "Restore pages". */
const fieldsTheBrowserKeeps = (page: Page) =>
	page
		.locator('input:not([type]), input[type=text], input[type=search], textarea')
		.evaluateAll((fields) =>
			(fields as (HTMLInputElement | HTMLTextAreaElement)[])
				.filter((field) => field.autocomplete !== 'off')
				.map((field) => field.outerHTML),
		);

const requestsOf = (page: Page) => {
	const requests: string[] = [];
	page.on('request', (request) => requests.push(`${request.method()} ${request.url()} ${request.postData() ?? ''}`));
	return requests;
};

test('no field of the local Desk lets the browser keep what is typed in it', async ({ page }) => {
	await openLocalDesk(page);
	expect(await fieldsTheBrowserKeeps(page)).toEqual([]);
	await connect(page);
	await newDocument(page, 'Secret plan', 'secret words');
	expect(await fieldsTheBrowserKeeps(page)).toEqual([]);

	await choose(page, 'Secret plan.md', 'Rename');
	await expect(tree(page).getByRole('textbox')).toBeVisible();
	expect(await fieldsTheBrowserKeeps(page)).toEqual([]);
	await typeName(page, 'Secret note');
	await desk(page).getByRole('button', { name: 'New folder' }).click();
	await expect(tree(page).getByRole('textbox')).toBeVisible();
	expect(await fieldsTheBrowserKeeps(page)).toEqual([]);
	await typeName(page, 'Secret folder');
	await choose(page, 'Secret note.md', 'Move to');
	await expect(page.getByRole('dialog').getByRole('option', { name: 'Secret folder' })).toBeVisible();
	expect(await fieldsTheBrowserKeeps(page)).toEqual([]);
	await page.keyboard.press('Escape');

	await choose(page, 'Secret diary', 'New spreadsheet');
	await desk(page).getByRole('grid').locator('tbody td').nth(0).click();
	await page.keyboard.type('secret cell');
	await expect(desk(page).getByRole('grid').locator('textarea')).toHaveValue('secret cell');
	expect(await fieldsTheBrowserKeeps(page)).toEqual([]);
	await page.keyboard.press('Enter');

	await choose(page, 'Secret diary', 'New record');
	for (const kind of ['Text', 'Long text', 'Number', 'Date', 'Choice']) {
		await desk(page).getByRole('button', { name: 'Type of the new attribute' }).click();
		await page.getByRole('option', { name: kind, exact: true }).click();
		await desk(page).getByRole('button', { name: 'Add', exact: true }).click();
	}
	expect(await fieldsTheBrowserKeeps(page)).toEqual([]);
});

test('the assistant of the account Desk is told nothing about open local documents', async ({ page }) => {
	const turns: string[] = [];
	await page.route('**/api/ai/**', async (route) => {
		if (route.request().method() !== 'POST') return route.fulfill({ json: { data: { items: [], providers: [] } } });
		turns.push(route.request().postData() ?? '');
		await route.fulfill({ status: 503, json: { error: { code: 'unavailable', message: 'played' } } });
	});
	await openLocalDesk(page);
	await connect(page);
	await newDocument(page, 'Secret plan', 'secret words');
	await choose(page, 'Secret diary', 'New spreadsheet');
	await desk(page).getByRole('grid').locator('tbody td').nth(0).click();
	await page.keyboard.type('secret cell');
	await page.keyboard.press('Enter');
	await row(page, 'Secret plan.md').click();
	await text(page, 'Secret plan.md').fill('secret words that are not saved yet');
	const signIn = await playAccount(page);
	await signIn(true);
	const requests = requestsOf(page);

	await mode(page, 'My account').click();
	await expect(desk(page)).toBeHidden();
	await page.getByPlaceholder(/message/i).fill('What is open on my desk?');
	await page.keyboard.press('Enter');
	await expect.poll(() => turns.length).toBeGreaterThan(0);

	expect(JSON.parse(turns[0])).toHaveProperty('deskLayout');
	expect(turns.join()).toContain('What is open on my desk?');
	expect(turns.join()).not.toMatch(SECRET);
	expect(requests.filter((request) => SECRET.test(request))).toEqual([]);
});

test('with analytics allowed, mode changes and a thrown error still tell nobody a name or a word', async ({
	page,
	context,
	baseURL,
}) => {
	await context.addCookies([{ name: 'v10r_consent', value: 'analytics', url: baseURL }]);
	const requests = requestsOf(page);
	await openLocalDesk(page);
	await connect(page);
	await newDocument(page, 'Secret plan', 'secret words');
	const throwSecret = () =>
		page.evaluate(
			() =>
				void setTimeout(() => {
					throw new Error('secret words in an error');
				}),
		);
	await throwSecret();
	await mode(page, 'Demo').click();
	await expect(desk(page)).toBeHidden();
	await mode(page, 'This device').click();
	await expect(text(page, 'Secret plan.md')).toHaveValue('secret words');
	await throwSecret();
	await text(page, 'Secret plan.md').fill('secret words again');
	await desk(page).getByRole('button', { name: 'Save now' }).click();
	await expect(status(page)).toHaveText('Saved in Velociraptor');
	expect(await files(page)).toEqual({ 'Secret plan.md': 'secret words again' });
	await page.goto('/docs/pattern-library');
	await expect(page.getByRole('heading').first()).toBeVisible();

	expect(requests.some((request) => request.includes('/api/analytics/'))).toBe(true);
	expect(requests.filter((request) => SECRET.test(request))).toEqual([]);
	expect(await keptByTheBrowser(page)).not.toMatch(SECRET);
});
