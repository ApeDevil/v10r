import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Browser, chromium, expect, type Page, test } from '@playwright/test';

/**
 * The reference experiences E1–E5, the experimental rounds and the lab
 * (docs/blueprint/experiences/portable-experiences.md, Phase II).
 *
 * - WebMCP runs on Chromium's own implementation (`--enable-features=WebMCP`), imperative and
 *   declarative, in a browser launched for it; everything else runs without it.
 * - The MCP App runs in the test host built from the official packages (`mcp-apps-host/host.ts`):
 *   a real MCP client, a real sandboxed iframe — an SDK host, not ChatGPT or Claude.
 * - WebGL runs on SwiftShader; the fallback is checked with WebGL switched off at launch.
 */

declare global {
	interface Document {
		modelContext: {
			getTools(): Promise<{ name: string; inputSchema?: { properties?: Record<string, unknown> } }[]>;
			executeTool(tool: { name: string }, input: Record<string, unknown>): Promise<string>;
		};
	}
}

const LAB = '/showcases/experiences';
const PAGES = {
	E1: `${LAB}/static-image`,
	E2: `${LAB}/pipe-specification`,
	E3: `${LAB}/heat-flow-calculator`,
	E4: `${LAB}/glyph-turntable`,
	E5: `${LAB}/lit-cube`,
} as const;
const CHROMIUM = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined;
const GPU = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

/** Open an experience page and wait until it listens to edits (the dev server compiles on first load). */
async function open(page: Page, path: string) {
	await page.goto(path);
	await expect(page.getByTestId('parameter-experience')).toHaveAttribute('data-hydrated', 'true', { timeout: 60_000 });
}

async function pinRound(page: Page, round: string, back: string) {
	await page.goto(`/api/experiences/round/${round}?return=${encodeURIComponent(back)}`);
	await expect(page.getByTestId('parameter-experience')).toHaveAttribute('data-hydrated', 'true', { timeout: 60_000 });
}

async function toolNames(page: Page): Promise<string[]> {
	return page.evaluate(async () => (await document.modelContext.getTools()).map((tool) => tool.name).sort());
}

async function callTool(page: Page, name: string, input: Record<string, unknown> = {}) {
	const text = await page.evaluate(
		async ({ name, input }) => {
			const tool = (await document.modelContext.getTools()).find((candidate) => candidate.name === name);
			if (!tool) throw new Error(`no site tool ${name}`);
			return document.modelContext.executeTool(tool, input);
		},
		{ name, input },
	);
	return JSON.parse(text) as { ok: boolean; address?: string; refusal?: string; runtime?: Record<string, unknown> };
}

test.describe('every reference experience works as a plain page', () => {
	for (const [code, path] of Object.entries(PAGES)) {
		test(`${code} renders its state without errors`, async ({ page }) => {
			const errors: string[] = [];
			page.on('pageerror', (error) => errors.push(error.message));
			await page.goto(path);
			await expect(page.getByTestId('parameter-experience')).toBeVisible();
			await expect(page.getByTestId('experience-handoff')).toContainText(path);
			expect(errors).toEqual([]);
		});
	}

	test('E3: a changed parameter recomputes in place and is written to the address', async ({ page }) => {
		await open(page, PAGES.E3);
		const result = page.getByTestId('calculator-result');
		const before = await result.textContent();
		await page.getByLabel('Flow temperature (°C)').fill('55');
		await page.getByLabel('Flow temperature (°C)').press('Tab');
		await expect(page).toHaveURL(/flow=55/);
		await expect(result).not.toHaveText(before ?? '');
		await expect(page.getByTestId('handoff-address')).toContainText('flow=55');
	});

	test('E3: a value that breaks a rule is refused with the field to fix, and nothing changes', async ({ page }) => {
		await open(page, `${PAGES.E3}?flow=30`);
		await page.getByLabel('Source temperature (°C)').fill('25');
		await page.getByLabel('Source temperature (°C)').press('Tab');
		await expect(page.getByRole('alert').filter({ hasText: 'above the source' })).toBeVisible();
		await expect(page).toHaveURL(/flow=30$/);
	});

	test('E2: the form shows its result only once submitted; an edit reopens it', async ({ page }) => {
		await open(page, PAGES.E2);
		await expect(page.getByTestId('pipe-result')).toHaveCount(0);
		await page.getByLabel('Nominal size').selectOption('32');
		await page.getByRole('button', { name: 'Submit' }).click();
		await expect(page.getByTestId('pipe-result')).toContainText('HW-DN32');
		await expect(page).toHaveURL(/submitted=1/);
		await page.getByLabel('Length (m)').fill('12');
		await page.getByLabel('Length (m)').press('Tab');
		await expect(page.getByTestId('pipe-result')).toHaveCount(0);
	});

	test('E2 without JavaScript: the form is an ordinary GET form onto its own address', async ({ browser }) => {
		const context = await browser.newContext({ javaScriptEnabled: false });
		const page = await context.newPage();
		await page.goto(PAGES.E2);
		await page.getByLabel('Nominal size').selectOption('20');
		await page.getByRole('button', { name: 'Submit' }).click();
		await expect(page).toHaveURL(/nominal=20/);
		await expect(page.getByTestId('pipe-result')).toContainText('HW-DN20');
		await context.close();
	});

	test('a mistyped address opens the experience and names what it could not use', async ({ page }) => {
		await page.goto(`${PAGES.E3}?output=lots&flow=%E0%A4%A&quality=0.6`);
		await expect(page.getByTestId('address-issues')).toContainText('Heating output');
		await expect(page.getByLabel('Quality factor')).toHaveValue('0.6');
	});

	test('E4: the glyph turns and drops detail below the compact size', async ({ page }) => {
		await open(page, `${PAGES.E4}?yaw=45`);
		await expect(page.getByTestId('glyph-figure')).toHaveAttribute('data-yaw', '45');
		await page.getByLabel('Size (px)').fill('48');
		await page.getByLabel('Size (px)').press('Tab');
		await expect(page.getByTestId('glyph-detail')).toHaveAttribute('data-detail', 'compact');
	});
});

test.describe('E5 rendering paths', () => {
	test('WebGL where the browser gives a context', async ({ page }) => {
		await page.goto(PAGES.E5);
		await expect(page.getByTestId('lit-cube')).toHaveAttribute('data-rendering', /^webgl2?$/);
		await expect(page.getByTestId('rendering-path')).toHaveAttribute('data-path', /^webgl2?$/);
	});

	test('?rendering=svg forces the identical SVG fallback', async ({ page }) => {
		await page.goto(`${PAGES.E5}?rendering=svg`);
		await expect(page.getByTestId('rendering-path')).toHaveAttribute('data-path', 'svg');
		await expect(page.getByTestId('lit-cube')).toHaveAttribute('data-rendering', 'svg');
		await expect(page.getByTestId('lit-cube').locator('svg polygon')).toHaveCount(3);
	});

	test('WebGL switched off: the SVG fallback, with the reason, and no error', async ({ baseURL }) => {
		const browser = await chromium.launch({ args: ['--disable-webgl', '--disable-3d-apis'], executablePath: CHROMIUM });
		const page = await browser.newPage({ baseURL });
		const errors: string[] = [];
		page.on('pageerror', (error) => errors.push(error.message));
		await page.goto(PAGES.E5);
		await expect(page.getByTestId('rendering-path')).toHaveAttribute('data-path', 'svg');
		await expect(page.getByTestId('rendering-path')).toContainText('no WebGL context');
		await expect(page.getByTestId('lit-cube').locator('svg polygon')).toHaveCount(3);
		expect(errors).toEqual([]);
		await browser.close();
	});
});

test.describe('experimental rounds keep one mechanism from influencing another', () => {
	let browser: Browser;
	let page: Page;
	test.beforeEach(async ({ baseURL }) => {
		browser = await chromium.launch({ args: ['--enable-features=WebMCP', ...GPU], executablePath: CHROMIUM });
		page = await browser.newPage({ baseURL });
	});
	test.afterEach(async () => {
		await browser.close();
	});

	test('R0: no site tools, no structured hints, no MCP in the handoff; the notice says so', async () => {
		await pinRound(page, 'r0', PAGES.E3);
		await expect(page.getByTestId('experiment-round')).toHaveAttribute('data-round', 'r0');
		await page.waitForTimeout(1500);
		expect(await toolNames(page)).toEqual([]);
		await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(0);
		await expect(page.locator('link[rel="alternate"][type="application/json"]')).toHaveCount(0);
		await expect(page.getByTestId('handoff-mcp')).toHaveCount(0);
	});

	test('R1: site tools only — no hints, and the handoff names no MCP server', async () => {
		await pinRound(page, 'r1', PAGES.E3);
		await expect.poll(() => toolNames(page)).toContain('heat_flow_calculator_set');
		await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(0);
		const handoff = JSON.parse(
			await page.evaluate(async () => {
				const tool = (await document.modelContext.getTools()).find(
					(entry) => entry.name === 'heat_flow_calculator_handoff',
				);
				return document.modelContext.executeTool(tool as { name: string }, {});
			}),
		);
		expect(handoff.handoff.mcp).toBeUndefined();
	});

	test('R2 and R3: hints and MCP handoff, no site tools', async () => {
		for (const round of ['r2', 'r3']) {
			await pinRound(page, round, PAGES.E3);
			await expect(page.getByTestId('experiment-round')).toHaveAttribute('data-round', round);
			await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(1);
			await expect(page.getByTestId('handoff-mcp')).toBeVisible();
			await page.waitForTimeout(1500);
			expect(await toolNames(page)).toEqual([]);
		}
	});

	test('R4 (the default): an agent sets a parameter, the person sees it, the agent reads the person', async () => {
		await page.goto(PAGES.E3);
		await expect(page.getByTestId('experiment-round')).toHaveCount(0);
		await expect
			.poll(() => toolNames(page))
			.toEqual([
				'heat_flow_calculator_handoff',
				'heat_flow_calculator_reset',
				'heat_flow_calculator_set',
				'heat_flow_calculator_view',
			]);
		const set = await callTool(page, 'heat_flow_calculator_set', { flow: 45, output: 10 });
		expect(set.ok).toBe(true);
		await expect(page).toHaveURL(/output=10&flow=45/);
		await expect(page.getByLabel('Flow temperature (°C)')).toHaveValue('45');

		await page.getByLabel('Temperature spread (K)').fill('7');
		await page.getByLabel('Temperature spread (K)').press('Tab');
		const view = await callTool(page, 'heat_flow_calculator_view');
		expect(view.address).toContain('spread=7');

		const refused = await callTool(page, 'heat_flow_calculator_set', { flow: 'hot' });
		expect(refused).toMatchObject({ ok: false, refusal: 'invalid_input' });
		await expect(page.getByLabel('Flow temperature (°C)')).toHaveValue('45');
	});

	test('E5 site tools report the rendering path the page actually got', async () => {
		await page.goto(PAGES.E5);
		await expect.poll(() => toolNames(page)).toContain('lit_cube_view');
		const view = await callTool(page, 'lit_cube_view');
		expect(view.runtime?.rendering).toMatch(/^webgl2?$/);
	});

	test('E2 declarative: the form itself is the tool, and the imperative tools stand down', async () => {
		// The tool exists from the server-rendered HTML alone; the page answers it once hydrated
		// (before that, a submit is the plain GET form: the browser navigates and the agent gets null).
		await open(page, `${PAGES.E2}?webmcp=declarative`);
		await expect.poll(() => toolNames(page)).toEqual(['pipe_specification_form']);
		const schema = await page.evaluate(
			async () => (await document.modelContext.getTools())[0].inputSchema?.properties ?? {},
		);
		expect(Object.keys(schema)).toEqual(expect.arrayContaining(['medium', 'nominal', 'length', 'circuit']));
		// The agent fills the form; Chromium leaves the submit to the person (no `toolautosubmit`).
		const call = page.evaluate(async () => {
			const [tool] = await document.modelContext.getTools();
			return document.modelContext.executeTool(tool, { nominal: '40', length: 20, circuit: 'Loop A' });
		});
		await expect(page.getByLabel('Nominal size')).toHaveValue('40');
		await expect(page.getByTestId('pipe-result')).toHaveCount(0);
		await page.getByRole('button', { name: 'Submit' }).click();
		const answer = JSON.parse(await call);
		test.info().annotations.push({ type: 'declarative-answer', description: JSON.stringify(answer).slice(0, 400) });
		expect(answer.snapshot.result.code).toMatch(/^HW-DN40-20/);
		await expect(page.getByTestId('pipe-result')).toContainText('HW-DN40');
	});

	test('clearing the pin returns to the default round', async () => {
		await pinRound(page, 'r0', PAGES.E1);
		await page.getByRole('link', { name: 'Clear the pinned round' }).click();
		await expect(page.getByTestId('experiment-round')).toHaveCount(0);
		await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(1);
	});
});

test('the lab lists every experience and round, and what this browser offers', async ({ page }) => {
	await page.goto(LAB);
	for (const id of [
		'static-image',
		'pipe-specification',
		'heat-flow-calculator',
		'glyph-turntable',
		'lit-cube',
		'product-browser',
	]) {
		await expect(page.getByTestId(`lab-experience-${id}`)).toBeVisible();
	}
	for (const round of ['r0', 'r1', 'r2', 'r3', 'r4', 'r5'])
		await expect(page.getByTestId(`round-${round}`)).toBeVisible();
	await expect(page.getByTestId('lab-current-round')).toHaveAttribute('data-round', 'r4');
	await expect(page.getByTestId('runtime-webmcp')).toHaveText('no');
	await expect(page.getByTestId('lab-endpoint')).toHaveText(/\/api\/mcp\/experiences$/);
	await page.getByTestId('round-r2').getByRole('link', { name: 'Pin' }).click();
	await expect(page.getByTestId('lab-current-round')).toHaveAttribute('data-round', 'r2');
	await expect(page.getByTestId('lab-current-round')).toHaveAttribute('data-pinned', 'true');
});

test('the 3D hub links to the lab without a global navigation entry', async ({ page }) => {
	await page.goto('/showcases/3d');
	await page.getByRole('link', { name: /Portable experiences/ }).click();
	await expect(page).toHaveURL(/\/showcases\/experiences$/);
});

test.describe('the generic MCP App View in an SDK test host', () => {
	let host: string;
	test.beforeAll(() => {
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
		host = readFileSync(join(out, 'host.js'), 'utf8');
	});

	async function openInHost(page: Page, args: Record<string, unknown>) {
		await page.goto('/api/experiences/lit-cube/state');
		await page.setContent('<!doctype html><html><body style="margin:0"></body></html>');
		await page.addScriptTag({ content: host, type: 'module' });
		await page.evaluate(
			(args) =>
				window.openInMcpAppsHost({
					endpoint: `${location.origin}/api/mcp/experiences`,
					tool: 'open_experience',
					arguments: args,
				}),
			args,
		);
		const log = await page.evaluate(() => window.mcpAppsHost);
		expect(log.error).toBeUndefined();
		expect(log.ready).toBe(true);
		return page.frameLocator('iframe[title="MCP App"]');
	}

	test('E3: an edit inside the View recomputes there and tells the host', async ({ page }, testInfo) => {
		const view = await openInHost(page, { experience: 'heat-flow-calculator' });
		await expect(view.locator('.experience')).toHaveAttribute('data-experience', 'heat-flow-calculator');
		await view.getByLabel('Flow temperature (°C)').fill('50');
		await view.getByLabel('Flow temperature (°C)').press('Tab');
		await expect
			.poll(() => page.evaluate(() => JSON.stringify(window.mcpAppsHost.modelContext.at(-1) ?? null)))
			.toContain('flow=50');
		await testInfo.attach('mcp-app-calculator', { body: await page.screenshot(), contentType: 'image/png' });
	});

	test('E2: the form submits inside the View', async ({ page }) => {
		const view = await openInHost(page, { address: '/showcases/experiences/pipe-specification?nominal=20' });
		await view.getByRole('button', { name: 'Submit' }).click();
		await expect(view.locator('.result')).toContainText('HW-DN20');
	});

	test('E5: the View reports the rendering path it got in the host', async ({ page }, testInfo) => {
		const view = await openInHost(page, { experience: 'lit-cube' });
		await expect(view.locator('.rendering')).toHaveAttribute('data-path', /^(webgl2?|svg)$/);
		const path = await view.locator('.rendering').getAttribute('data-path');
		testInfo.annotations.push({ type: 'view-rendering', description: path ?? 'none' });
		await expect
			.poll(() => page.evaluate(() => JSON.stringify(window.mcpAppsHost.modelContext.at(-1) ?? null)))
			.toContain('rendering');
	});
});
