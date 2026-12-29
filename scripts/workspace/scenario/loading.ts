/**
 * What the browser loads at each step of the Desk, counted on the production build: files and gzip bytes that
 * the step asked for and the steps before it had not.
 *
 *   bun run build && node --experimental-strip-types scripts/workspace/scenario/loading.ts
 *
 * Headless, with a folder in the browser's own storage. Half a minute.
 */
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { chromium, expect, type Page } from '@playwright/test';
import { CONSENT_COOKIE } from '../../../src/lib/analytics/consent-cookie.ts';
import {
	choose,
	connect,
	desk,
	mode,
	newDocument,
	pretendFolderPicker,
	row,
} from '../../../tests/browser/local-desk.ts';
import { openRecordedSite } from './recorded-site.ts';

const SETTLED_MS = 1200;
const site = await openRecordedSite(4196);
const browser = await chromium.launch({
	executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? '/opt/pw-browsers/chromium',
});

async function openPage(): Promise<Page> {
	const context = await browser.newContext();
	await context.addCookies([{ name: CONSENT_COOKIE, value: 'necessary', url: site.origin }]);
	const page = await context.newPage();
	await pretendFolderPicker(page);
	page.on('requestfinished', (request) => {
		const { pathname } = new URL(request.url());
		if (/\.(js|css)$/.test(pathname)) loaded.add(pathname);
	});
	return page;
}

const loaded = new Set<string>();
const sent = (path: string) => gzipSync(readFileSync(`.vercel/output/static${path}`)).length;
async function step(name: string, work: () => Promise<unknown>) {
	loaded.clear();
	await work();
	await page.waitForTimeout(SETTLED_MS);
	const kB = [...loaded].reduce((sum, path) => sum + sent(path), 0) / 1000;
	console.info(name, JSON.stringify({ files: loaded.size, kB: Number(kB.toFixed(1)) }));
}

const page = await openPage();
try {
	await step('open the Desk (Demo)', async () => {
		await page.goto(`${site.origin}/showcases/desk`);
		await expect(mode(page, 'Demo')).toBeVisible();
	});
	await step('choose "This device"', async () => {
		await expect(async () => {
			await mode(page, 'This device').click();
			await expect(desk(page)).toBeVisible({ timeout: 1000 });
		}).toPass();
	});
	await step('connect a folder and make a project', () => connect(page));
	await step('write Markdown', () => newDocument(page, 'Plan', 'text'));
	await step('show the preview', () => desk(page).getByRole('button', { name: 'Show preview' }).click());
	await step('make a sheet', async () => {
		await choose(page, 'Secret diary', 'New Spreadsheet');
		await expect(desk(page).getByRole('grid')).toBeVisible();
	});
	await step('make a record', async () => {
		await choose(page, 'Secret diary', 'New Record');
		await expect(row(page, 'Record.json')).toBeVisible();
	});
	const controls = page.getByTestId('workspace-controls');
	await step('open the workspace controls', async () => {
		await page.getByRole('button', { name: 'Workspace and resources' }).click();
		await expect(controls).toBeVisible();
	});
	await step('copy to the example service', async () => {
		await controls.getByRole('button', { name: 'Copy a project to another place' }).click();
		await controls.getByRole('radio', { name: 'To the example service' }).click();
		await controls.getByRole('button', { name: 'See what will be copied' }).click();
		await controls.getByRole('button', { name: 'Copy now' }).click();
		await expect(controls).toContainText('Copied and compared.');
	});
} finally {
	await browser.close();
	site.close();
}
process.exit(0);
