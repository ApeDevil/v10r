import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Browser, chromium, expect, type Frame, type Page, test } from '@playwright/test';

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
			getTools(): Promise<{ name: string; inputSchema?: { properties?: Record<string, unknown> } }[]>;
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

type BrowserReport = {
	stages: Record<string, { ok: boolean; detail: string }>;
	events: string[];
	readbacks: number;
	aim: (key: string) => { x: number; y: number } | null;
};
/** The package browser's report, as the runtime leaves it on the View's window. */
type WithReport = { v10rBrowserReport: BrowserReport };

/** The official-packages test host with the experiences MCP's product browser open at `classId`. */
async function openProductBrowserApp(page: Page, classId: string) {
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
	await page.evaluate(
		(classId) =>
			window.openInMcpAppsHost({
				endpoint: `${location.origin}/api/mcp/experiences`,
				tool: 'open_product_browser',
				arguments: { classId },
			}),
		classId,
	);
	const log = await page.evaluate(() => window.mcpAppsHost);
	expect(log.error).toBeUndefined();
	expect(log.ready).toBe(true);
	expect(log.resourceMimeType).toBe('text/html;profile=mcp-app');
	const handle = await page.locator('iframe[title="MCP App"]').elementHandle();
	const frame = await handle?.contentFrame();
	if (!frame) throw new Error('no View frame');
	return { view: page.frameLocator('iframe[title="MCP App"]'), frame };
}

const browserReport = (frame: Frame) =>
	frame.evaluate(
		() => JSON.parse(JSON.stringify((window as unknown as WithReport).v10rBrowserReport)) as Omit<BrowserReport, 'aim'>,
	);
const classShown = async (frame: Frame) => (await browserReport(frame)).stages.state?.detail ?? '';

/** Press the glyph of `key` on its own triangles, as a person would. */
async function pressGlyph(page: Page, frame: Frame, key: string) {
	await expect
		.poll(() => frame.evaluate((k) => (window as unknown as WithReport).v10rBrowserReport.aim(k) !== null, key))
		.toBe(true);
	const aim = await frame.evaluate((k) => (window as unknown as WithReport).v10rBrowserReport.aim(k), key);
	const box = await frame.locator('#stage').boundingBox();
	if (!aim || !box) throw new Error(`no glyph to press for ${key}`);
	await page.mouse.click(box.x + aim.x, box.y + aim.y);
	await expect.poll(() => classShown(frame)).toContain(`class ${key} `);
}

test('the MCP App opens in original 3D from its embedded package, navigates by the models, and reports to the host', async ({
	page,
}, testInfo) => {
	const { view, frame } = await openProductBrowserApp(page, 'heat-pump/air-to-water');
	await expect(frame.locator('body')).toHaveAttribute('data-browser-ready', '3d', { timeout: 60_000 });
	const seen = await browserReport(frame);
	for (const stage of ['retrieve', 'integrity', 'parse', 'identity', 'render', 'state'])
		expect(seen.stages[stage]?.ok, `${stage}: ${seen.stages[stage]?.detail}`).toBe(true);
	// The package travelled inside the View: nothing was fetched.
	expect(seen.stages.retrieve.detail).toContain('(embedded)');
	expect(seen.stages.integrity.detail).toContain('= published');
	expect(seen.stages.identity.detail).toBe('16 of 16 glyph geometry digests = package (kernel)');
	// The tool result's class, not the entry.
	await expect.poll(() => classShown(frame)).toContain('class heat-pump/air-to-water ');
	await testInfo.attach('mcp-app-3d-air-to-water', { body: await page.screenshot(), contentType: 'image/png' });

	// Split → Indoor Unit by pressing the models; each move reaches the conversation.
	await pressGlyph(page, frame, 'heat-pump/air-to-water/split');
	await expect
		.poll(() => page.evaluate(() => JSON.stringify(window.mcpAppsHost.modelContext.at(-1) ?? null)))
		.toContain('heat-pump/air-to-water/split');
	await pressGlyph(page, frame, 'heat-pump/air-to-water/split/indoor-unit');
	await expect
		.poll(() => page.evaluate(() => JSON.stringify(window.mcpAppsHost.modelContext.at(-1) ?? null)))
		.toContain('heat-pump/air-to-water/split/indoor-unit');
	await testInfo.attach('mcp-app-3d-indoor-unit', { body: await page.screenshot(), contentType: 'image/png' });

	// Up, back, turn and zoom.
	await view.locator('[data-act=up]').click();
	await expect.poll(() => classShown(frame)).toContain('class heat-pump/air-to-water/split ');
	await view.locator('[data-act=back]').click();
	await expect.poll(() => classShown(frame)).toContain('class heat-pump/air-to-water/split/indoor-unit ');
	const box = await frame.locator('#stage').boundingBox();
	if (!box) throw new Error('no canvas');
	const y = box.y + Math.min(box.height / 2, 200);
	await page.mouse.move(box.x + box.width / 2, y);
	await page.mouse.down();
	await page.mouse.move(box.x + box.width / 2 + 120, y + 20, { steps: 6 });
	await page.mouse.up();
	await view.locator('[data-zoom="1.25"]').click();
	await expect.poll(async () => (await browserReport(frame)).stages.interact?.ok).toBe(true);

	// The continuation link leaves through the host, at the same class.
	await view.locator('#continue').click();
	await expect
		.poll(() => page.evaluate(() => window.mcpAppsHost.links.at(-1)))
		.toMatch(/\/product-browser\/heat-pump\/air-to-water\/split\/indoor-unit$/);
	await view.getByRole('button', { name: 'Ask about this' }).click();
	await expect.poll(() => page.evaluate(() => window.mcpAppsHost.messages.length)).toBe(1);
	// About the class shown now, not the one the tool result opened.
	expect(JSON.stringify(await page.evaluate(() => window.mcpAppsHost.messages[0]))).toContain(
		'heat-pump/air-to-water/split/indoor-unit',
	);
	// Bounded: one readback per settled state, never per frame.
	expect((await browserReport(frame)).readbacks).toBeLessThanOrEqual(8);

	// The 2D picture is a switch away, at the same class, and back.
	await view.getByRole('button', { name: 'Show as 2D picture' }).click();
	await expect(view.locator('.stage[data-moving="false"]')).toHaveAttribute(
		'data-class',
		'heat-pump/air-to-water/split/indoor-unit',
	);
	await expect(frame.locator('#stage')).toBeHidden();
	await view.getByRole('button', { name: 'Show in 3D' }).click();
	await expect(frame.locator('#stage')).toBeVisible();
});

test('the MCP App SVG stage draws the website state, navigates, and reports to the host', async ({
	page,
}, testInfo) => {
	const { view } = await openProductBrowserApp(page, 'heat-pump/air-to-water');
	await view.getByRole('button', { name: 'Show as 2D picture' }).click();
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

test.describe('MCP App without WebGL', () => {
	// Its own browser: WebGL off is a launch flag.
	let browser: Browser;
	let page: Page;
	test.beforeEach(async ({ baseURL }) => {
		browser = await chromium.launch({ args: ['--disable-3d-apis'], executablePath: CHROMIUM });
		page = await browser.newPage({ baseURL, viewport: { width: 1280, height: 900 } });
	});
	test.afterEach(async () => {
		await browser.close();
	});

	test('falls back to the SVG stage and says why, at the same class', async () => {
		const { view, frame } = await openProductBrowserApp(page, 'heat-pump/air-to-water');
		await expect(frame.locator('body')).toHaveAttribute('data-browser-ready', 'failed', { timeout: 60_000 });
		await expect(view.locator('.stage')).toHaveAttribute('data-class', 'heat-pump/air-to-water');
		await expect(view.getByRole('status')).toContainText('The 3D view cannot run here');
		await expect(view.getByRole('button', { name: 'Show in 3D' })).toHaveCount(0);
	});
});
