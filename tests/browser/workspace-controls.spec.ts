import type { Page } from '@playwright/test';
import { expect, test } from './fixed-conditions.ts';
import { connect, desk, keptByTheBrowser, mode, newDocument, openLocalDesk, writeFile } from './local-desk.ts';

/** Words that must stay on the device start with `secret`. */
const SECRET = /secret/i;

/** Each call of the browser's folder window answers with the folder named by `nextFolder`. */
test.beforeEach(({ page }) =>
	page.addInitScript(() =>
		Object.assign(window, {
			nextFolder: 'Plans',
			showDirectoryPicker: async () =>
				(await navigator.storage.getDirectory()).getDirectoryHandle(
					(window as unknown as { nextFolder: string }).nextFolder,
					{ create: true },
				),
		}),
	),
);

const chooseNext = (page: Page, folder: string) =>
	page.evaluate((nextFolder) => void Object.assign(window, { nextFolder }), folder);
const controls = (page: Page) => page.getByTestId('workspace-controls');
const button = (page: Page, name: string) => controls(page).getByRole('button', { name });

/** A press on a busy page can run into its time limit and still open the dialog, which then covers the button. */
async function openControls(page: Page, opener = page.getByRole('button', { name: 'Workspaces and storage' })) {
	await expect(async () => {
		if (!(await page.getByRole('dialog').isVisible())) await opener.click({ timeout: 1000 });
		await expect(controls(page)).toBeVisible({ timeout: 5000 });
	}).toPass();
}

function watchRequests(page: Page) {
	const requests: string[] = [];
	page.on('request', (request) => requests.push(`${request.method()} ${request.url()} ${request.postData() ?? ''}`));
	return () =>
		requests.filter((request) => !request.startsWith('GET ') || /\/api\//.test(request) || SECRET.test(request));
}

test('says that no workspace is open, and what is not measured', async ({ page }) => {
	await page.goto('/showcases/desk');
	await openControls(page);
	const panel = controls(page);
	await expect(panel).toContainText('No workspace is open in this tab.');
	await expect(panel).toContainText('How much space the Desk of an account takes is not measured yet.');
	await expect(panel.locator('[data-resource]')).toHaveCount(0);
	await expect(panel.getByRole('radio', { name: 'Demo' })).toBeChecked();
});

test('says what is saved, backed up and large, and exports one project', async ({ page }) => {
	await openLocalDesk(page);
	await connect(page, { remember: true });
	await newDocument(page, 'Secret plan', 'secret words');
	await writeFile(page, 'secret film.mp4', 'x'.repeat(1_500_000));
	const offending = watchRequests(page);
	await openControls(page);
	const panel = controls(page);
	await expect(panel).toContainText('Velociraptor');
	await expect(panel).toContainText('Everything you typed is saved in Velociraptor.');
	await expect(panel).toContainText('No backup file is known here.');
	await expect(panel).toContainText('Not measured yet.');

	await button(page, 'Measure').click();
	await expect(panel).toContainText('All projects together: 1.5 MB');
	const large = panel.locator('ol > li');
	await expect(large).toHaveCount(1);
	await expect(large).toContainText('secret film.mp4');
	await expect(large).toContainText('not included in backup files');

	const save = async (what: string) => {
		await button(page, 'Back up, export or restore').click();
		const dialog = page.getByRole('dialog', { name: 'Backup files' });
		await dialog.getByRole('radio', { name: what }).click();
		const started = page.waitForEvent('download');
		await dialog.getByRole('button', { name: 'Save a backup file' }).click();
		expect((await started).suggestedFilename()).not.toMatch(SECRET);
		await page.keyboard.press('Escape');
		await expect(dialog).toHaveCount(0);
	};
	await save('Secret diary');
	await expect(panel).toContainText('does not hold everything');
	await save('All projects');
	await expect(panel).toContainText('Last complete backup file:');
	expect(offending()).toEqual([]);
	expect(await keptByTheBrowser(page)).not.toMatch(SECRET);

	await page.reload();
	await openControls(page);
	await controls(page).getByRole('button', { name: 'Reconnect' }).click();
	await expect(controls(page)).toContainText('Last complete backup file:');
});

test('copies a project to another folder, and switches only when asked', async ({ page }) => {
	await openLocalDesk(page);
	await connect(page);
	await newDocument(page, 'Secret plan', 'secret words');
	const offending = watchRequests(page);
	await openControls(page);
	const panel = controls(page);

	await button(page, 'Copy a project to another place').click();
	await expect(panel.getByRole('radio', { name: 'To the example service' })).toHaveCount(0);
	await chooseNext(page, 'Elsewhere');
	await button(page, 'Choose folder').click();
	const setup = page.getByRole('dialog', { name: 'Work in a folder on this device' });
	await setup.getByRole('button', { name: 'Create a workspace' }).click();
	await setup.getByText('In an empty folder made for this').click();
	await setup.getByRole('textbox', { name: 'Name' }).fill('Elsewhere');
	await setup.getByRole('button', { name: 'Choose folder' }).click();
	await expect(page.getByTestId('transfer-disclosure')).toContainText('Documents: 1. Other files: 0. 12 bytes');
	await button(page, 'Copy now').click();
	await expect(panel).toContainText('Copied and compared.');
	await expect(desk(page)).toContainText('Velociraptor');
	await button(page, 'Work in Elsewhere now').click();
	await expect(panel).toContainText('Elsewhere');
	await expect(desk(page)).toContainText('Elsewhere');
	expect(offending()).toEqual([]);
	expect(await keptByTheBrowser(page)).not.toMatch(SECRET);
});

test('works with the keyboard alone, and asks before a tab workspace ends', async ({ page }) => {
	await page.goto('/showcases/desk');
	const open = page.getByRole('button', { name: 'Workspaces and storage' });
	await expect(async () => {
		await open.focus();
		await page.keyboard.press('Enter');
		await expect(controls(page)).toBeVisible({ timeout: 5000 });
	}).toPass();
	const reach = async (name: string) => {
		await expect(async () => {
			await page.keyboard.press('Tab');
			await expect(button(page, name)).toBeFocused({ timeout: 100 });
		}).toPass({ intervals: [0] });
		await page.keyboard.press('Enter');
	};
	await reach('Work only in this tab');
	await expect(controls(page)).toContainText('What you open here is kept in this tab’s memory');
	await expect(controls(page)).toBeFocused();
	await reach('Open it on the Desk');
	await expect(controls(page)).toHaveCount(0);
	await expect(mode(page, 'This device')).toHaveAttribute('aria-pressed', 'true');
	await expect(page.getByRole('textbox', { name: 'Untitled.md' })).toBeFocused();
	await page.keyboard.type('Secret words');

	await open.focus();
	await page.keyboard.press('Enter');
	await reach('End this workspace');
	const asked = page.getByRole('dialog', { name: 'Only in this tab' });
	await expect(asked).toContainText('will be lost');
	await page.keyboard.press('Escape');
	await expect(asked).toHaveCount(0);
	await expect(controls(page)).toContainText('Open now');
	await page.keyboard.press('Escape');
	await expect(controls(page)).toHaveCount(0);
	await expect(open).toBeFocused();
});

for (const locale of ['', '/de', '/ru'])
	test(`fits a phone${locale && ` in ${locale.slice(1)}`}`, async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 640 });
		await page.goto(`${locale}/showcases/desk`);
		await openControls(page, page.locator('.desk-bar > button'));
		await controls(page).getByRole('button').nth(1).click();
		await expect(controls(page).getByRole('alert')).toBeVisible();
		const wide = await controls(page).evaluate((panel) => {
			const { right } = panel.getBoundingClientRect();
			return [...panel.querySelectorAll('*')]
				.filter((element) => element.getBoundingClientRect().right > right + 1)
				.map((element) => element.outerHTML.slice(0, 120));
		});
		expect(wide).toEqual([]);
	});

/** The page's own load needs an account in a database, so its answer is written here. */
async function openAccountSettings(page: Page) {
	const flat = (value: unknown, entries: unknown[] = []) => {
		const at = entries.push(null) - 1;
		entries[at] =
			value && typeof value === 'object'
				? Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, flat(inner, entries).at]))
				: value;
		return { at, entries };
	};
	const node = (value: unknown) => ({ type: 'data', data: flat(value).entries, uses: {} });
	const user = { id: 'ada', name: 'Ada', email: 'ada@example.test', image: null };
	const data = {
		displayName: 'Ada',
		theme: 'light',
		displayDensity: 'comfortable',
		locale: 'en',
		timezone: 'UTC',
		dateFormat: 'relative',
		sidebarWidth: 240,
		reduceMotion: false,
	};
	await page.route('**/account/settings/__data.json*', (route) =>
		route.fulfill({
			json: {
				type: 'data',
				nodes: [
					null,
					{ type: 'skip' },
					node({
						user,
						unreadCount: 0,
						session: { expiresAt: '2099-01-01T00:00:00.000Z', user },
						isAdmin: false,
						staticDelivery: false,
					}),
					node({
						title: 'Settings',
						avatarUrl: null,
						form: { id: 'settings', valid: true, posted: false, errors: {}, data },
					}),
				],
			},
		}),
	);
	await page.evaluate(() => {
		const link = Object.assign(document.createElement('a'), {
			href: '/account/settings',
			textContent: 'To the settings',
		});
		document.querySelector('main')?.prepend(link);
	});
	await page.getByRole('link', { name: 'To the settings' }).click();
	await expect(page).toHaveURL(/account\/settings$/);
}

test('is the same panel in the account settings, with the same open workspace', async ({ page }) => {
	await openLocalDesk(page);
	await connect(page);
	await openAccountSettings(page);
	await openControls(page);
	const panel = controls(page);
	await expect(panel).toContainText('Velociraptor');
	await expect(panel.getByRole('radio', { name: 'My account' })).toBeVisible();
	await button(page, 'Open it on the Desk').click();
	await expect(desk(page)).toContainText('Velociraptor');
});
