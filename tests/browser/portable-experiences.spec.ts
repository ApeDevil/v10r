import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Browser, chromium, expect, type Page, test } from '@playwright/test';

/**
 * The portable experience (docs/blueprint/experiences/portable-experiences.md): one state, the same
 * picture and the same moves through every exposure.
 *
 * - WebMCP: Chromium's own implementation (`--enable-features=WebMCP`), not a stub — the page's
 *   site tools are listed and called through `document.modelContext.getTools()/executeTool()`, as
 *   a browser agent does, and a call moves the page a person is looking at.
 * - MCP Apps: a host built from the official packages (`mcp-apps-host/host.ts`) connects an MCP
 *   client to `/api/mcp/experiences`, reads the View resource, renders it in a sandboxed iframe
 *   and records what the View asks of the host.
 */

/** The slice of Chromium's WebMCP an agent uses, and the test host's handle (`mcp-apps-host/host.ts`). */
declare global {
	interface Document {
		modelContext: {
			getTools(): Promise<{ name: string }[]>;
			executeTool(tool: { name: string }, input: Record<string, unknown>): Promise<string>;
		};
	}
}

const BROWSER = '/showcases/3d/product-browser';
const CHROMIUM = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined;

type ToolAnswer = { ok: boolean; address?: string; refusal?: string; handoff?: { mcp: { endpoint: string } } };

async function siteTools(page: Page): Promise<string[]> {
	await expect
		.poll(() => page.evaluate(async () => (await document.modelContext.getTools()).length), { timeout: 60_000 })
		.toBeGreaterThanOrEqual(5);
	return page.evaluate(async () => (await document.modelContext.getTools()).map((tool) => tool.name).sort());
}

async function callSiteTool(page: Page, name: string, input: Record<string, unknown> = {}): Promise<ToolAnswer> {
	const text = await page.evaluate(
		async ({ name, input }) => {
			const tool = (await document.modelContext.getTools()).find((candidate) => candidate.name === name);
			if (!tool) throw new Error(`no site tool ${name}`);
			return document.modelContext.executeTool(tool, input);
		},
		{ name, input },
	);
	return JSON.parse(text) as ToolAnswer;
}

test.describe('WebMCP site tools (Chromium with WebMCP)', () => {
	// Its own browser: WebMCP is a launch flag, and the other specs must run without it.
	let browser: Browser;
	let page: Page;
	test.beforeEach(async ({ baseURL }) => {
		browser = await chromium.launch({ args: ['--enable-features=WebMCP'], executablePath: CHROMIUM });
		page = await browser.newPage({ baseURL, viewport: { width: 1440, height: 1000 } });
	});
	test.afterEach(async () => {
		await browser.close();
	});

	test('the browser page offers its moves to an agent, and a call moves the page', async () => {
		await page.goto(BROWSER);
		expect(await siteTools(page)).toEqual([
			'product_browser_find',
			'product_browser_handoff',
			'product_browser_open',
			'product_browser_up',
			'product_browser_view',
		]);
		const stage = page.getByTestId('product-stage');

		const opened = await callSiteTool(page, 'product_browser_open', { classId: 'heat-pump/air-to-water' });
		expect(opened.ok).toBe(true);
		await expect(page).toHaveURL(/\/product-browser\/heat-pump\/air-to-water$/);
		await expect(stage).toHaveAttribute('data-class', 'heat-pump/air-to-water');
		await expect(stage.getByRole('link', { name: 'Split' })).toBeVisible();

		// The person clicks; the agent reads what the person did.
		await stage.getByRole('link', { name: 'Split' }).click();
		await expect(stage).toHaveAttribute('data-class', 'heat-pump/air-to-water/split');
		const view = await callSiteTool(page, 'product_browser_view');
		expect(view.address).toMatch(/\/heat-pump\/air-to-water\/split$/);

		const up = await callSiteTool(page, 'product_browser_up');
		expect(up.ok).toBe(true);
		await expect(stage).toHaveAttribute('data-class', 'heat-pump/air-to-water');

		const handoff = await callSiteTool(page, 'product_browser_handoff');
		expect(handoff.handoff?.mcp.endpoint).toMatch(/\/api\/mcp\/experiences$/);

		const refused = await callSiteTool(page, 'product_browser_open', { classId: 'heat-pump/fusion' });
		expect(refused).toMatchObject({ ok: false, refusal: 'not_found' });
		await expect(stage).toHaveAttribute('data-class', 'heat-pump/air-to-water');
	});

	test('leaving the browser withdraws its tools', async () => {
		await page.goto(`${BROWSER}/heat-pump`);
		await siteTools(page);
		await page.getByRole('link', { name: '3D', exact: true }).first().click();
		await expect(page).not.toHaveURL(/product-browser/);
		await expect.poll(() => page.evaluate(async () => (await document.modelContext.getTools()).length)).toBe(0);
	});
});

test('without WebMCP the page registers nothing and still works', async ({ page }) => {
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	await page.goto(`${BROWSER}/heat-pump`);
	expect(await page.evaluate(() => 'modelContext' in document)).toBe(false);
	await page.getByTestId('product-stage').getByRole('link', { name: 'Air-to-Water' }).click();
	await expect(page.getByTestId('product-stage')).toHaveAttribute('data-class', 'heat-pump/air-to-water');
	expect(errors).toEqual([]);
});

test('the page states its state for readers that do not run it', async ({ page, request }) => {
	await page.goto(`${BROWSER}/heat-pump/air-to-water`);
	const jsonLd = JSON.parse((await page.locator('script[type="application/ld+json"]').first().textContent()) ?? '{}');
	expect(jsonLd['@type']).toBe('WebPage');
	expect(jsonLd.mainEntity.itemListElement.map((item: { name: string }) => item.name)).toContain('Split');
	const alternate = await page.locator('link[rel="alternate"][type="application/json"]').getAttribute('href');
	const state = await (await request.get(alternate ?? '')).json();
	expect(state.snapshot.state.classId).toBe('heat-pump/air-to-water');
	const picture = await request.get(state.picture);
	expect(picture.headers()['content-type']).toContain('image/svg+xml');
});

test('the MCP App draws the website state, navigates, and reports to the host', async ({ page }, testInfo) => {
	const out = mkdtempSync(join(tmpdir(), 'mcp-apps-host-'));
	execFileSync('bun', [
		'build',
		'tests/browser/mcp-apps-host/host.ts',
		'--target',
		'browser',
		'--format',
		'esm',
		'--outdir',
		out,
	]);
	const host = readFileSync(join(out, 'host.js'), 'utf8');

	// Same origin as the server, so the host's MCP client can reach it.
	await page.goto('/api/experiences/product-browser/state');
	await page.setContent('<!doctype html><html><body style="margin:0"></body></html>');
	await page.addScriptTag({ content: host, type: 'module' });
	await page.evaluate(() =>
		window.openInMcpAppsHost({
			endpoint: `${location.origin}/api/mcp/experiences`,
			tool: 'open_product_browser',
			arguments: { classId: 'heat-pump/air-to-water' },
		}),
	);
	const log = await page.evaluate(() => window.mcpAppsHost);
	expect(log.error).toBeUndefined();
	expect(log.ready).toBe(true);
	expect(log.resourceMimeType).toBe('text/html;profile=mcp-app');

	const view = page.frameLocator('iframe[title="MCP App"]');
	await expect(view.locator('.stage')).toHaveAttribute('data-class', 'heat-pump/air-to-water');
	await expect(view.getByRole('button', { name: 'Split' })).toBeVisible();
	await testInfo.attach('mcp-app-air-to-water', { body: await page.screenshot(), contentType: 'image/png' });

	await view.getByRole('button', { name: 'Split' }).click();
	await expect(view.locator('.stage[data-moving="false"]')).toHaveAttribute(
		'data-class',
		'heat-pump/air-to-water/split',
	);
	await expect
		.poll(() => page.evaluate(() => JSON.stringify(window.mcpAppsHost.modelContext.at(-1) ?? null)))
		.toContain('heat-pump/air-to-water/split');

	await view.getByRole('button', { name: 'Up' }).click();
	await expect(view.locator('.stage[data-moving="false"]')).toHaveAttribute('data-class', 'heat-pump/air-to-water');

	await view.getByRole('searchbox').fill('brine');
	await view.getByRole('button', { name: 'Heat Pump › Brine-to-Water' }).click();
	await expect(view.locator('.stage[data-moving="false"]')).toHaveAttribute('data-class', 'heat-pump/brine-to-water');

	await view.getByRole('button', { name: 'Open on v10r.dev' }).click();
	await expect
		.poll(() => page.evaluate(() => window.mcpAppsHost.links.at(-1)))
		.toMatch(/\/product-browser\/heat-pump\/brine-to-water$/);
	await view.getByRole('button', { name: 'Ask about this' }).click();
	await expect.poll(() => page.evaluate(() => window.mcpAppsHost.messages.length)).toBe(1);
});

test('the laboratory hands a state over', async ({ page }) => {
	await page.goto(`${BROWSER}/portable?class=heat-pump/air-to-water/split`);
	await expect(page.getByTestId('handoff-address')).toHaveText(/\/product-browser\/heat-pump\/air-to-water\/split$/);
	await expect(page.getByTestId('handoff-picture')).toHaveJSProperty('complete', true);
	expect(
		await page.getByTestId('handoff-picture').evaluate((image: HTMLImageElement) => image.naturalWidth),
	).toBeGreaterThan(0);
	await expect(page.getByTestId('webmcp-status')).toHaveAttribute('data-present', 'false');
});
