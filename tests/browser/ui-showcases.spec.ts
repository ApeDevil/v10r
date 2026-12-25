import type { Locator, Page } from '@playwright/test';
import { STYLE_COOKIE_NAME } from '../../src/lib/styles/random/cookie.ts';
import { spacing } from '../../src/lib/styles/tokens.ts';
import { expect, styleCookie, test } from './fixed-conditions.ts';

/**
 * The /showcases/ui pages, each driven for what its pattern records say it shows. Every test
 * starts from the same visitor (`fixed-conditions.ts`) and needs no service.
 */

/** The section bar marks the section in view from the browser only, so a marked chip means the page answers clicks. */
async function open(page: Page, path: string) {
	await page.goto(path);
	await expect(page.getByRole('navigation').locator('button[aria-current="true"]').first()).toBeVisible();
}

const css = (target: Locator, property: string) =>
	target.evaluate((element, name) => getComputedStyle(element).getPropertyValue(name), property);
const pixels = async (target: Locator, property: string) => Number.parseFloat(await css(target, property));
const demo = (page: Page, title: string) =>
	page.locator('.demo-card').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
/** The left edge opens the sidebar on hover, so a pointer that touches nothing waits on the right. */
const restPointer = (page: Page) => page.mouse.move(1430, 500);
/** Checkboxes are drawn by their label; the input itself is visually hidden. */
const check = (scope: Page | Locator, name: string) => scope.getByRole('checkbox', { name }).dispatchEvent('click');

test.describe('components', () => {
	test('the primitives page answers input: a tag, a switch, an exclusive toggle and a list', async ({ page }) => {
		await open(page, '/showcases/ui/components');
		await expect(page).toHaveURL(/\/showcases\/ui\/components\/primitives$/);

		const tags = demo(page, 'Tag Input');
		await tags.getByPlaceholder('Type and press Enter...').fill('runes');
		await tags.getByPlaceholder('Type and press Enter...').press('Enter');
		await expect(tags.getByText('runes', { exact: true })).toBeVisible();

		const notifications = page.getByRole('switch', { name: 'Notifications' });
		await expect(notifications).toHaveAttribute('aria-checked', 'false');
		await notifications.click();
		await expect(notifications).toHaveAttribute('aria-checked', 'true');

		const alignment = demo(page, 'Toggle Group');
		await alignment.getByText('Right', { exact: true }).click();
		await expect(alignment.locator('[data-state="on"]')).toHaveText(['Right']);

		const framework = demo(page, 'Combobox').getByRole('combobox');
		await framework.pressSequentially('Solid');
		await page.getByRole('option', { name: 'SolidJS' }).click();
		await expect(framework).toHaveValue('SolidJS');
	});

	test('an action in flight is disabled and announced, then offered again', async ({ page }) => {
		await open(page, '/showcases/ui/components/primitives');
		const loading = demo(page, 'Loading States');
		await loading.getByRole('button', { name: 'Save changes' }).click();
		await expect(loading.getByRole('button', { name: /Saving/ })).toBeDisabled();
		await expect(loading.getByRole('status', { name: 'Saving' })).toBeVisible();
		await expect(loading.getByRole('button', { name: 'Delete' })).toBeEnabled();
		await expect(loading.getByRole('button', { name: 'Save changes' })).toBeEnabled();
		await expect(loading.getByRole('status')).toHaveCount(0);
	});

	test('skeletons hold the shape of what is loading and are announced', async ({ page }) => {
		await open(page, '/showcases/ui/components/primitives');
		const skeletons = demo(page, 'Skeleton');
		await skeletons.scrollIntoViewIfNeeded();
		const announced = skeletons.getByRole('status');
		expect(await announced.count()).toBeGreaterThanOrEqual(3);
		for (const placeholder of await announced.all()) {
			await expect(placeholder).toHaveAccessibleName(/\S/);
			const box = await placeholder.boundingBox();
			expect(box?.width).toBeGreaterThan(0);
			expect(box?.height).toBeGreaterThan(0);
		}
		await expect(skeletons.locator('.animate-pulse').first()).toHaveAttribute('aria-hidden', 'true');
	});

	test('the empty state says what is missing', async ({ page }) => {
		await open(page, '/showcases/ui/components/composites');
		const empty = demo(page, 'Empty State').getByRole('status');
		await expect(empty.getByRole('heading', { name: 'No items' })).toBeVisible();
		await expect(empty).toContainText('There are no items to display.');
		await expect(empty.locator('.empty-icon')).toHaveAttribute('aria-hidden', 'true');
	});

	test('the composites page gives feedback: a dismissed alert goes, a toast comes', async ({ page }) => {
		await open(page, '/showcases/ui/components/composites');
		const alert = demo(page, 'Closable Alert');
		await expect(alert.getByText('You can close this alert.')).toBeVisible();
		await alert.getByRole('button').click();
		await expect(alert.getByText('You can close this alert.')).toHaveCount(0);

		await page.getByRole('button', { name: 'Warning Toast' }).click();
		await expect(page.getByText('This is a warning toast message!')).toBeVisible();
	});
});

test.describe('layouts', () => {
	test('stacks space their children by the token they name, and children add no margin', async ({ page }) => {
		await open(page, '/showcases/ui/layouts');
		const gaps: number[] = [];
		for (const step of ['2', '4', '6'] as const) {
			const boxes = demo(page, 'Stack')
				.locator('.demo-group')
				.filter({ hasText: `gap="${step}"` })
				.locator('.box');
			const [first, second] = [await boxes.nth(0).boundingBox(), await boxes.nth(1).boundingBox()];
			if (!first || !second) throw new Error('a box is not drawn');
			const token = await page.evaluate((width) => {
				const probe = document.body.appendChild(document.createElement('div'));
				probe.style.width = width;
				const drawn = probe.getBoundingClientRect().width;
				probe.remove();
				return drawn;
			}, spacing[step]);
			const gap = second.y - first.y - first.height;
			expect(Math.abs(gap - token)).toBeLessThan(0.6);
			expect(await pixels(boxes.nth(1), 'margin-top')).toBe(0);
			gaps.push(gap);
		}
		expect(gaps).toEqual([...gaps].sort((a, b) => a - b));
		expect(new Set(gaps).size).toBe(3);
	});

	test('each nested surface is one level above its parent, with its own rim', async ({ page }) => {
		await open(page, '/showcases/ui/layouts');
		const bands = page.locator('.rel-demo .rel-band');
		await expect(bands).toHaveCount(4);
		const levels = await bands.evaluateAll((all) => all.map((band) => band.getAttribute('data-elevation')));
		expect(levels).toEqual(['1', '2', '3', '4']);
		for (const [index, band] of (await bands.all()).entries()) {
			expect(await band.locator('.rel-band').count()).toBe(3 - index);
		}

		await page.getByRole('button', { name: 'Open a real dialog' }).click();
		const dialog = page.getByRole('dialog', { name: 'A real dialog' });
		await expect(dialog).toHaveAttribute('data-elevation', '1');
		await page.keyboard.press('Escape');
		await expect(dialog).toHaveCount(0);
		await expect(page.getByRole('button', { name: 'Open a real dialog' })).toBeFocused();
	});
});

test.describe('tokens and type', () => {
	test('every colour swatch paints its token, and the theme button changes the value behind it', async ({ page }) => {
		await open(page, '/showcases/ui/tokens');
		const swatches = page.locator('#tok-colors .color-swatch');
		const painted = () =>
			swatches.evaluateAll((all) =>
				all.map((swatch) => {
					const name = swatch.querySelector('.color-var')?.textContent ?? '';
					const preview = swatch.querySelector('.color-preview');
					const canvas = new OffscreenCanvas(1, 1).getContext('2d');
					if (!preview || !canvas) return { name, alpha: 0, lightness: 0 };
					canvas.fillStyle = getComputedStyle(preview).backgroundColor;
					canvas.fillRect(0, 0, 1, 1);
					const [red, green, blue, alpha] = canvas.getImageData(0, 0, 1, 1).data;
					return { name, alpha, lightness: 0.2126 * red + 0.7152 * green + 0.0722 * blue };
				}),
			);
		const light = await painted();
		expect(light.length).toBeGreaterThan(30);
		expect(light.filter(({ alpha }) => alpha === 0)).toEqual([]);

		await page.getByRole('button', { name: 'Toggle theme' }).click();
		await expect(page.locator('html')).toHaveClass(/dark/);
		const dark = async () => new Map((await painted()).map(({ name, lightness }) => [name, lightness]));
		const before = new Map(light.map(({ name, lightness }) => [name, lightness]));
		await expect.poll(async () => (await dark()).get('--color-bg')).toBeLessThan(before.get('--color-bg') ?? 0);
		const after = await dark();
		expect(after.get('--color-fg')).toBeGreaterThan(before.get('--color-fg') ?? 255);
		expect([...after.keys()]).toEqual([...before.keys()]);
	});

	test('the printed type scale is the drawn one, smallest to largest', async ({ page }) => {
		await open(page, '/showcases/ui/tokens');
		const drawn = await page.locator('#tok-typography .type-sample').evaluateAll((samples) =>
			samples.map((sample) => {
				const preview = sample.querySelector('.type-preview');
				const probe = sample.appendChild(document.createElement('span'));
				probe.style.fontSize = sample.querySelector('.type-value')?.textContent ?? '';
				const printed = getComputedStyle(probe).fontSize;
				probe.remove();
				return { printed, drawn: preview ? getComputedStyle(preview).fontSize : '' };
			}),
		);
		expect(drawn.length).toBeGreaterThan(5);
		for (const sample of drawn) expect(sample.drawn).toBe(sample.printed);
		const sizes = drawn.map((sample) => Number.parseFloat(sample.drawn));
		expect(sizes).toEqual([...sizes].sort((a, b) => a - b));
	});

	test('headings grow with the window and keep their order at both ends', async ({ page }) => {
		const sizes = async () => {
			const all: number[] = [];
			for (const text of ['Heading 1', 'Heading 2', 'Heading 3', 'Heading 4'])
				all.push(await pixels(page.getByText(text, { exact: true }), 'font-size'));
			return all;
		};
		await page.goto('/showcases/ui/typography');
		const wide = await sizes();
		await page.setViewportSize({ width: 390, height: 844 });
		await expect.poll(async () => (await sizes())[0]).toBeLessThan(wide[0]);
		const narrow = await sizes();
		for (const scale of [wide, narrow]) expect(scale).toEqual([...scale].sort((a, b) => b - a));
		for (const [index, size] of narrow.entries()) expect(size).toBeLessThanOrEqual(wide[index]);
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
	});

	test('a font pick is in the address without a load, survives a reload and leaves with the default', async ({
		page,
		outsideRequests,
	}) => {
		await page.goto('/showcases/ui/typography?from=elsewhere', { waitUntil: 'networkidle' });
		const loads: string[] = [];
		page.on('request', (request) => {
			if (request.isNavigationRequest() || request.url().includes('__data.json')) loads.push(request.url());
		});
		const pick = (family: string) => page.locator('.font-option').filter({ hasText: family }).first();
		await expect(async () => {
			await pick('Work Sans').click();
			await expect(page).toHaveURL(/font=Work(\+|%20)Sans/, { timeout: 700 });
		}).toPass();
		await expect(page).toHaveURL(/from=elsewhere/);
		expect(loads).toEqual([]);

		await page.reload();
		await expect(page.locator('.preview')).toHaveCSS('font-family', /Work Sans/);
		await expect(async () => {
			await pick('System').click();
			await expect(page).not.toHaveURL(/font=/, { timeout: 700 });
		}).toPass();
		await expect(page).toHaveURL(/from=elsewhere/);
		expect(outsideRequests.every((url) => url.startsWith('https://fonts.googleapis.com/'))).toBe(true);
	});

	test('ornaments take their colour from the palette the visitor holds', async ({ page, context, baseURL }) => {
		const mark = demo(page, 'Theme Colors').locator('svg').first();
		const colors: string[] = [];
		for (const palette of ['P1', 'P3'] as const) {
			await context.addCookies([
				{ name: STYLE_COOKIE_NAME, value: styleCookie(palette), url: baseURL ?? 'http://localhost:5173' },
			]);
			await open(page, '/showcases/ui/decorative');
			await expect(page).toHaveURL(/\/showcases\/ui\/decorative\/ornaments$/);
			await expect(page.locator('html')).toHaveAttribute('data-palette', palette);
			const primary = await page.evaluate(() => {
				const probe = document.body.appendChild(document.createElement('i'));
				probe.style.color = 'var(--color-primary)';
				const { color } = getComputedStyle(probe);
				probe.remove();
				return color;
			});
			const painted = await mark.evaluate((svg) =>
				[svg, ...svg.querySelectorAll('*')].flatMap((node) => [
					getComputedStyle(node).fill,
					getComputedStyle(node).color,
				]),
			);
			expect(painted).toContain(primary);
			colors.push(primary);
		}
		expect(colors[0]).not.toBe(colors[1]);
	});
});

test.describe('tables, menus and splits', () => {
	test('a table header sorts its rows up, down and back to the given order', async ({ page }) => {
		await open(page, '/showcases/ui/tables');
		const ledger = page.locator('#tbl-ledger');
		const header = ledger.locator('th').filter({ hasText: 'Department' });
		const departments = () => ledger.getByRole('row').locator('td:nth-child(2)').allInnerTexts();
		const given = await departments();
		const ascending = [...given].sort((a, b) => a.localeCompare(b));
		expect(ascending).not.toEqual(given);
		expect([...ascending].reverse()).not.toEqual(given);
		for (const [sort, rows] of [
			['ascending', ascending],
			['descending', [...ascending].reverse()],
			['none', given],
		] as const) {
			await header.getByRole('button').click();
			await expect(header).toHaveAttribute('aria-sort', sort);
			expect(await departments()).toEqual(rows);
		}
	});

	test('each menu form opens its actions: overflow, right click, menu bar and palette', async ({ page }) => {
		await open(page, '/showcases/ui/menus');
		const items = page.getByRole('menu').getByRole('menuitem');

		await page.getByRole('button', { name: 'More actions for Invoice #1042' }).click();
		await expect(items).toHaveText(['View Details', 'Edit', 'Duplicate', 'Archive', 'Delete']);
		await page.keyboard.press('Escape');
		await expect(items).toHaveCount(0);

		await page.getByText('Source Code', { exact: true }).click({ button: 'right' });
		await expect(items).toHaveText(['Open in Editor', 'View Raw', 'Copy Path', 'Blame']);
		await page.keyboard.press('Escape');
		await expect(items).toHaveCount(0);

		const editor = demo(page, 'Code Editor Menu Bar');
		await expect(editor.getByText('Minimap: Off')).toBeVisible();
		await editor.getByRole('menuitem', { name: 'View' }).click();
		await page.getByRole('menuitemcheckbox', { name: 'Minimap' }).click();
		await expect(editor.getByText('Minimap: On')).toBeVisible();
		await page.keyboard.press('Escape');

		await page.getByRole('button', { name: /Open Command Palette/ }).click();
		const palette = page.getByRole('dialog');
		await palette.getByRole('combobox').fill('Authentication');
		await expect(palette.getByRole('option').first()).toContainText('Authentication');
		await page.keyboard.press('Escape');
		await expect(palette).toHaveCount(0);
	});

	test('the selection bar exists only while something is selected', async ({ page }) => {
		await open(page, '/showcases/ui/menus');
		const bar = page.getByRole('toolbar', { name: /selected$/ });
		await expect(bar).toHaveCount(0);
		await check(page, 'Select Ada Lovelace');
		await expect(bar).toHaveAccessibleName('1 item selected');
		await check(page, 'Select All');
		await expect(bar).toHaveCount(0);
		await check(page, 'Select All');
		await expect(bar).toHaveAccessibleName('5 items selected');
		await bar.getByRole('button', { name: 'Archive' }).click();
		await expect(bar).toHaveCount(0);
	});

	test('a divider moves with the keyboard inside its limits and its place survives a reload', async ({ page }) => {
		await open(page, '/showcases/ui/splits');
		await expect(page).toHaveURL(/\/showcases\/ui\/splits\/resizable$/);
		const bounded = page.locator('#splits-resizable-horizontal').getByRole('separator');
		await bounded.focus();
		for (let press = 0; press < 12; press++) await page.keyboard.press('ArrowLeft');
		await expect(bounded).toHaveAttribute('aria-valuenow', '20');

		const kept = page.locator('#splits-resizable-persistent').getByRole('separator');
		await expect(kept).toHaveAttribute('aria-valuenow', '30');
		await kept.focus();
		await page.keyboard.press('ArrowRight');
		await expect(kept).not.toHaveAttribute('aria-valuenow', '30');
		const moved = await kept.getAttribute('aria-valuenow');
		await expect
			.poll(() => page.evaluate(() => localStorage.getItem('paneforge:showcase-persistent')))
			.toContain(`"layout":[${moved},`);
		await page.reload();
		await expect(kept).toHaveAttribute('aria-valuenow', moved ?? '');
	});
});

test.describe('latent cards', () => {
	const atlas = (page: Page) => demo(page, 'Footer actions').getByRole('article', { name: 'Atlas' });

	test('actions rest neutral but work, and hover only recolours them', async ({ page }) => {
		await open(page, '/showcases/ui/cards');
		const card = atlas(page);
		await card.scrollIntoViewIfNeeded();
		await restPointer(page);
		const action = card.getByRole('button', { name: 'Archive' });
		await expect(action).toBeEnabled();
		const resting = {
			color: await css(action, 'color'),
			opacity: await css(action, 'opacity'),
			box: await action.boundingBox(),
		};
		expect(resting.opacity).toBe('1');

		await card.getByRole('heading').hover();
		await expect(action).not.toHaveCSS('color', resting.color);
		expect(await action.boundingBox()).toEqual(resting.box);

		await restPointer(page);
		await expect(action).toHaveCSS('color', resting.color);
		await action.dispatchEvent('click');
		await expect(page.getByText('Last action: Archive Atlas')).toBeVisible();
	});

	test('keyboard focus engages a card, and hover never opens its depth', async ({ page }) => {
		await open(page, '/showcases/ui/cards');
		const card = atlas(page);
		await restPointer(page);
		const danger = card.getByRole('button', { name: 'Archive' });
		const resting = await css(danger, 'color');
		await card.getByRole('button', { name: 'Open' }).focus();
		await expect(danger).not.toHaveCSS('color', resting);

		const pack = page.getByRole('article').filter({ hasText: 'Carry-on backpack' });
		const fold = pack.getByRole('button', { name: 'Material' });
		await pack.getByRole('heading', { name: 'Travel pack 28' }).hover();
		await fold.hover();
		await expect(fold).toHaveAttribute('aria-expanded', 'false');
		await fold.click();
		await expect(fold).toHaveAttribute('aria-expanded', 'true');
		await expect(pack.getByText('Recycled ripstop shell')).toBeVisible();
	});
});

test('the dock works inside a card: tabs, activity bar and a layout that survives a reload', async ({ page }) => {
	await open(page, '/showcases/ui/dock');
	const dock = page.locator('.dock-container');
	const tab = (name: string) => dock.getByRole('tab', { name, exact: true });
	await expect(dock.getByRole('tab')).toHaveCount(6);
	await expect(tab('Explorer')).toHaveAttribute('aria-selected', 'true');

	await tab('Search').click();
	await expect(tab('Search')).toHaveAttribute('aria-selected', 'true');
	await expect(tab('Explorer')).toHaveAttribute('aria-selected', 'false');
	await expect(dock.getByText('Project-wide search.')).toBeVisible();

	const terminal = dock.getByRole('toolbar').getByRole('button', { name: 'Terminal' });
	await expect(terminal).toHaveAttribute('aria-pressed', 'true');
	await terminal.click();
	await expect(terminal).toHaveAttribute('aria-pressed', 'false');
	await expect(tab('Terminal')).toHaveCount(0);

	await expect
		.poll(() => page.evaluate(() => localStorage.getItem('dock-layout') ?? ''))
		.not.toContain('"terminal","output"');
	await page.reload();
	await expect(tab('Search')).toHaveAttribute('aria-selected', 'true');
	await expect(tab('Terminal')).toHaveCount(0);
	await expect(dock.getByRole('tab')).toHaveCount(5);
});
