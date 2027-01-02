import { expect, type Locator, type Page, test } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

async function open(page: Page, locale = '') {
	await page.context().addCookies([{ name: 'v10r_consent', value: 'necessary', url: test.info().project.use.baseURL }]);
	await page.goto(`${locale}/showcases/crossings`, { waitUntil: 'load' });
	const agents = page.getByRole('group').getByRole('button').nth(1);
	await expect(async () => {
		await agents.click();
		await expect(agents).toHaveAttribute('aria-pressed', 'true', { timeout: 1_000 });
	}).toPass();
}

const part = (page: Page, id: string) => page.locator(`section[aria-labelledby="${id}"]`);
const verdict = (section: Locator) => section.locator('[aria-live="polite"]');

async function attack(section: Locator, name: string) {
	await section.getByRole('button', { name, exact: false }).first().click();
	await section.getByRole('button', { name: 'Attack', exact: true }).click();
}

test('shows the seven answers of a crossing, weak and unknown ones included', async ({ page }) => {
	await open(page);
	const map = part(page, 'map');
	await map.getByRole('button', { name: /^Own services/ }).click();
	await expect(map.locator('details[open]')).toHaveCount(1);
	await expect(map.locator('[data-question]')).toHaveCount(8);
	await expect(map.locator('[data-question="identify"]')).toContainText('Weak');
	await expect(map.locator('[data-question="identify"]')).toContainText('Gap:');
	await expect(map.locator('[data-question="key-exchange"]')).toContainText('Unknown');
});

test('hides from the eavesdropper what was never sent', async ({ page }) => {
	await open(page);
	const agree = part(page, 'agree');
	await agree.getByRole('button', { name: 'Agree on a key' }).click();
	const keys = agree.locator('[data-value="key"] code');
	await expect(keys).toHaveCount(2);
	expect(await keys.first().textContent()).toBe(await keys.last().textContent());
	await expect(agree.locator('[data-value="message"]')).toContainText('See you at six');

	await agree.getByRole('radio', { name: 'The eavesdropper' }).click();
	await expect(keys).toHaveCount(0);
	await expect(agree.locator('[data-value="secret"] code')).toHaveCount(0);
	await expect(agree.locator('[data-value="open"] code')).toHaveCount(2);
	await expect(agree.locator('[data-value="message"]')).not.toContainText('See you at six');
});

test('lets each attack on a message work, and fail once it is protected', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await open(page);
	const section = part(page, 'attack');
	for (const [name, protection] of [
		['Record now, open later', 'A new key for every conversation'],
		['Send it again', 'Every order counts once'],
		['Steal the pass', 'The pass works on one device only'],
	]) {
		await attack(section, name);
		await expect(verdict(section)).toHaveAttribute('data-verdict', 'worked');
		await section.getByRole('switch', { name: protection }).click();
		await expect(verdict(section)).not.toHaveAttribute('data-verdict');
		await attack(section, name);
		await expect(verdict(section)).toHaveAttribute('data-verdict', 'failed');
	}
	await section.getByRole('switch', { name: 'The pass works on one device only' }).click();
	await section.getByRole('switch', { name: 'The pass expires after five minutes' }).click();
	await attack(section, 'Steal the pass');
	await expect(verdict(section)).toHaveAttribute('data-verdict', 'limited');
});

test('loads the garage on request, and its door opens or stays shut', async ({ page }) => {
	const libraries: string[] = [];
	page.on('request', (request) => {
		if (/\.wasm$/.test(request.url())) libraries.push(request.url());
	});
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await open(page);
	const garage = part(page, 'garage');
	expect(libraries).toEqual([]);
	await garage.getByRole('button', { name: 'Start the garage' }).click();
	const door = garage.locator('[data-door]');
	await expect(door).toHaveAttribute('data-door', 'closed');
	expect(libraries).toHaveLength(1);

	await garage.getByRole('button', { name: 'Open', exact: true }).click();
	await expect(door).toHaveAttribute('data-door', 'open');
	await garage.getByRole('button', { name: 'Close', exact: true }).click();
	await expect(door).toHaveAttribute('data-door', 'closed');

	for (const [name, protection, afterwards] of [
		['Record now, open later', 'New keys every ten minutes', 'closed'],
		['Send it again', 'The door counts the messages', 'open'],
		['Pose as the remote', 'The door believes only its paired remote', 'open'],
	]) {
		await attack(garage, name);
		await expect(verdict(garage)).toHaveAttribute('data-verdict', 'worked');
		await expect(door).toHaveAttribute('data-door', afterwards);
		await garage.getByRole('switch', { name: protection }).click();
		await attack(garage, name);
		await expect(verdict(garage)).toHaveAttribute('data-verdict', 'failed');
		await expect(door).toHaveAttribute('data-door', 'closed');
	}
});

test('is operable by keyboard alone and asks no server for the outcome', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await open(page);
	const requests: string[] = [];
	page.on('request', (request) => {
		if (request.resourceType() === 'fetch' && !/version\.json|\/_app\/|\.wasm/.test(request.url()))
			requests.push(request.url());
	});
	const section = part(page, 'attack');
	await section.getByRole('button', { name: /^Send it again/ }).focus();
	await page.keyboard.press('Enter');
	await page.keyboard.press('Tab');
	await page.keyboard.press('Tab');
	await expect(section.getByRole('switch')).toBeFocused();
	await page.keyboard.press('Space');
	await expect(section.getByRole('switch')).toBeChecked();
	await page.keyboard.press('Tab');
	await page.keyboard.press('Enter');
	await expect(verdict(section)).toHaveAttribute('data-verdict', 'failed');

	const map = part(page, 'map');
	await map.locator('summary').nth(1).focus();
	await page.keyboard.press('Enter');
	await expect(map.locator('details').nth(1)).toHaveAttribute('open');
	await expect(map.locator('details[open]')).toHaveCount(1);
	expect(requests).toEqual([]);
});

for (const locale of ['', '/de', '/ru']) {
	test(`fits a phone without sideways scrolling${locale && ` in ${locale.slice(1)}`}`, async ({ page }) => {
		await page.setViewportSize({ width: 360, height: 740 });
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await open(page, locale);
		await part(page, 'agree').getByRole('button').first().click();
		await expect(part(page, 'agree').locator('[data-value="message"]')).toBeVisible();
		await part(page, 'garage').getByRole('button').first().click();
		await expect(part(page, 'garage').locator('[data-door]')).toBeVisible();
		for (const id of ['attack', 'garage']) {
			for (const choice of await part(page, id).getByRole('group').first().getByRole('button').all()) {
				await choice.click();
				expect((await choice.boundingBox())?.height).toBeGreaterThanOrEqual(44);
				expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
			}
		}
	});
}
