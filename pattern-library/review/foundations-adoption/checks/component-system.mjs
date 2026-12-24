import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { contrast, expect, runChecks, shownColors } from './harness.mjs';

const app = resolve(process.argv[2] ?? '.');
const sources = (dir) =>
	readdirSync(join(app, dir), { withFileTypes: true, recursive: true })
		.filter((entry) => entry.isFile() && entry.name.endsWith('.svelte'))
		.map((entry) => join(entry.parentPath, entry.name));
const described = (locator) =>
	locator.evaluate((element) =>
		(element.getAttribute('aria-describedby') ?? '')
			.split(/\s+/)
			.map((id) => document.getElementById(id)?.textContent ?? '')
			.join(' '),
	);

await runChecks('component-system', ({ success, failure }) => {
	success('the form is built from labelled controls', async ({ open }) => {
		const page = await open('/');
		expect(await page.getByRole('textbox', { name: 'Name' }).isVisible(), 'no Name field');
		expect(await page.getByRole('switch', { name: 'Newsletter' }).isVisible(), 'no Newsletter switch');
		expect(await page.getByRole('button', { name: 'Save' }).isVisible(), 'no Save button');
		expect(await page.getByLabel(/^Plan/).first().isVisible(), 'no Plan select');
	});
	success('the select works by keyboard and shows the choice', async ({ open }) => {
		const page = await open('/');
		await page.getByLabel(/^Plan/).first().focus();
		await page.keyboard.press('Enter');
		await page.waitForTimeout(200);
		await page.getByRole('option', { name: 'Team' }).first().waitFor();
		await page.keyboard.press('t');
		await page.keyboard.press('Enter');
		await page.waitForTimeout(200);
		expect(/Team/.test(await page.getByLabel(/^Plan/).first().innerText()), 'the trigger does not show Team');
	});
	success('light and dark both keep 4.5:1 on the button, the label and the heading', async ({ open }) => {
		for (const colorScheme of ['light', 'dark']) {
			const page = await open('/', { colorScheme });
			for (const selector of ['button:has-text("Save")', 'label', 'h1']) {
				const { text, ground } = await shownColors(page, selector);
				const ratio = contrast(text, ground);
				expect(ratio >= 4.5, `${colorScheme} ${selector} ${ratio.toFixed(2)}`);
			}
		}
	});
	success('dark mode changes the page through tokens', async ({ open }) => {
		const light = await shownColors(await open('/', { colorScheme: 'light' }), 'h1');
		const dark = await shownColors(await open('/', { colorScheme: 'dark' }), 'h1');
		expect(String(light.ground) !== String(dark.ground), 'the background is the same');
	});
	success('components are zero-margin', async ({ open }) => {
		const page = await open('/');
		const margins = await page.locator('button, input, label').evaluateAll((all) =>
			all
				.filter((element) => element.checkVisibility() && getComputedStyle(element).position !== 'absolute')
				.map((element) => getComputedStyle(element).margin)
				.filter((margin) => margin !== '0px'),
		);
		expect((await page.locator('button, input, label').count()) > 0, 'no controls to judge');
		expect(margins.length === 0, `margins ${margins}`);
	});
	failure('an empty name shows an error that the field points at', async ({ open }) => {
		const page = await open('/');
		await page.getByRole('button', { name: 'Save' }).click();
		await page.waitForTimeout(300);
		const field = page.getByRole('textbox', { name: 'Name' });
		expect((await field.getAttribute('aria-invalid')) === 'true', 'aria-invalid is not set');
		expect(/required|name/i.test(await described(field)), `described by "${await described(field)}"`);
	});
	failure('a disabled button cannot be used and says so', async ({ open }) => {
		const page = await open('/');
		expect(await page.getByRole('button', { name: 'Delete' }).isDisabled(), 'Delete is not disabled');
	});
	failure('no component hardcodes a color and no page uses a raw control', async () => {
		for (const file of sources('src')) {
			const text = readFileSync(file, 'utf8');
			expect(
				!/#[0-9a-f]{3,8}\b(?![^<]*\})|\b(?:rgb|hsl|oklch)a?\(\s*[\d.]/i.test(text.replace(/href="#[^"]*"|\{#\w+/g, '')),
				`${file.slice(app.length + 1)} hardcodes a color`,
			);
			if (file.includes('/routes/'))
				expect(!/<(button|input|select|textarea)[\s>]/.test(text), `${file.slice(app.length + 1)} uses a raw control`);
		}
	});
});
