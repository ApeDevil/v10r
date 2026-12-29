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

async function openControls(page: Page) {
	await expect(async () => {
		await page.getByRole('button', { name: 'Workspace and resources' }).click({ timeout: 1000 });
		await expect(controls(page)).toBeVisible({ timeout: 5000 });
	}).toPass();
}

function watchRequests(page: Page) {
	const requests: string[] = [];
	page.on('request', (request) => requests.push(`${request.method()} ${request.url()} ${request.postData() ?? ''}`));
	return () =>
		requests.filter((request) => !request.startsWith('GET ') || /\/api\//.test(request) || SECRET.test(request));
}

test('shows example allowances and honest gaps to a visitor without a workspace', async ({ page }) => {
	await page.goto('/showcases/desk');
	await openControls(page);
	const panel = controls(page);
	await expect(panel).toContainText('No workspace is open in this tab.');
	await expect(panel).toContainText('All limits are invented examples');
	await expect(panel.locator('[data-resource]')).toHaveCount(4);
	for (const allowance of await panel.locator('[data-resource]').all())
		await expect(allowance).toContainText('Example');
	await expect(panel.locator('[data-resource="storage-bytes"]')).toContainText('0 byte of 50 MB used, 50 MB left');
	await expect(panel).toContainText('How much space the Desk of an account takes is not measured yet.');
	await expect(panel.getByRole('radio', { name: 'Only on this device' })).toBeChecked();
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
	await expect(panel).toContainText('Working in Velociraptor');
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

test('copies a project to the example service and to another folder, and switches only when asked', async ({
	page,
}) => {
	await openLocalDesk(page);
	await connect(page);
	await newDocument(page, 'Secret plan', 'secret words');
	const offending = watchRequests(page);
	await openControls(page);
	const panel = controls(page);

	await button(page, 'Copy a project to another place').click();
	await panel.getByRole('radio', { name: 'To the example service' }).click();
	await button(page, 'See what will be copied').click();
	const disclosure = page.getByTestId('transfer-disclosure');
	await expect(disclosure).toContainText('Documents: 1. Other files: 0. 12 byte');
	await expect(panel).toContainText('Nothing leaves your device');
	await button(page, 'Cancel').click();
	await button(page, 'Back').click();
	await expect(panel.locator('[data-resource="storage-bytes"]')).toContainText('0 byte of 50 MB used');

	await button(page, 'Copy a project to another place').click();
	await panel.getByRole('radio', { name: 'To the example service' }).click();
	await button(page, 'See what will be copied').click();
	await button(page, 'Copy now').click();
	await expect(panel).toContainText('Copied and compared.');
	await button(page, 'Done').click();
	await expect(panel.locator('[data-resource="storage-bytes"]')).toContainText('12 byte of 50 MB used');

	await button(page, 'Copy a project to another place').click();
	await chooseNext(page, 'Elsewhere');
	await button(page, 'Choose folder').click();
	const setup = page.getByRole('dialog', { name: 'Work in a folder on this device' });
	await setup.getByRole('button', { name: 'Create a workspace' }).click();
	await setup.getByText('In an empty folder made for this').click();
	await setup.getByRole('button', { name: 'Choose folder' }).click();
	await button(page, 'Copy now').click();
	await expect(panel).toContainText('Copied and compared.');
	await expect(desk(page)).toContainText('Working in Velociraptor');
	await button(page, 'Work in Elsewhere now').click();
	await expect(panel).toContainText('Working in Elsewhere');
	await expect(desk(page)).toContainText('Working in Elsewhere');

	await button(page, 'Copy a project to another place').click();
	await panel.getByRole('radio', { name: 'From the example service' }).click();
	await button(page, 'See what will be copied').click();
	await expect(disclosure).toContainText('An equal copy is already there.');
	expect(offending()).toEqual([]);
	expect(await keptByTheBrowser(page)).not.toMatch(SECRET);
});

test('runs nothing on a service until it is allowed, and then asks each time', async ({ page }) => {
	await openLocalDesk(page);
	await connect(page);
	await newDocument(page, 'Secret plan', 'secret words');
	const offending = watchRequests(page);
	await openControls(page);
	const panel = controls(page);
	const result = page.getByTestId('search-result');
	const sent = panel.locator('[data-resource="transfer-bytes"]');
	const find = async () => {
		await panel.getByRole('textbox', { name: 'Words' }).fill('SECRET words');
		await panel.getByRole('textbox', { name: 'Words' }).press('Enter');
	};

	await expect(panel.getByRole('radio', { name: 'Example service' })).toHaveCount(0);
	await find();
	await expect(result).toContainText('Documents found: 1');
	await expect(result).toContainText('Secret plan.md');
	await expect(sent).toContainText('0 byte of');

	await panel.getByRole('radio', { name: 'Ask me each time about a service' }).click();
	await expect(panel.getByRole('radio', { name: 'This device' }).last()).toBeChecked();
	await panel.getByRole('radio', { name: 'Example service' }).click();
	await find();
	const consent = page.getByTestId('remote-consent');
	await expect(consent).toBeFocused();
	await expect(consent).toContainText('To: Simulated service (example). Documents: 1');
	await consent.getByRole('button', { name: 'Do not send' }).click();
	await expect(result).toContainText('Nothing was sent');
	await expect(sent).toContainText('0 byte of');

	await find();
	await consent.getByRole('button', { name: 'Send and search' }).click();
	await expect(result).toContainText('Secret plan.md');
	await expect(sent).not.toContainText('0 byte of');
	expect(offending()).toEqual([]);
	expect(await keptByTheBrowser(page)).not.toMatch(SECRET);

	await panel.getByRole('radio', { name: 'Only on this device' }).click();
	await expect(panel.getByRole('radio', { name: 'Example service' })).toHaveCount(0);
});

test('works with the keyboard alone, and asks before a tab workspace ends', async ({ page }) => {
	await page.goto('/showcases/desk');
	const open = page.getByRole('button', { name: 'Workspace and resources' });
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
	await desk(page).getByRole('textbox', { name: 'Project name' }).fill('Secret diary');
	await desk(page).getByRole('button', { name: 'Create', exact: true }).click();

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
		await expect(async () => {
			await page.locator('.desk-bar > button').click({ timeout: 1000 });
			await expect(controls(page)).toBeVisible({ timeout: 5000 });
		}).toPass();
		await controls(page).getByRole('button').nth(1).click();
		await expect(controls(page).locator('form')).toBeVisible();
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
	await expect(panel).toContainText('Working in Velociraptor');
	await expect(panel.getByRole('radio', { name: 'My account' })).toBeVisible();
	await expect(panel.locator('[data-resource]')).toHaveCount(4);
	await button(page, 'Open it on the Desk').click();
	await expect(desk(page)).toContainText('Working in Velociraptor');
});
