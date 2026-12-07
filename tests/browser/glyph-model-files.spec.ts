import { expect, type Frame, type Page, test } from '@playwright/test';

/**
 * One original glyph as an interactive 3D model (C3D-01, `glyph-model-files.ts`): the viewer
 * document renders the kernel's geometry with WebGL from every published form, turns and zooms,
 * and reports each stage. The last two specs put the guide's code blocks into a sandboxed
 * `srcdoc` frame with an opaque origin — the shape of a chat host's HTML preview — with the
 * network allowed and refused. That is a local simulation, not a host: what ChatGPT does is
 * recorded by hand (docs/blueprint/experiences/connectionless-3d-glyph.md).
 */

const BASE = '/showcases/3d/product-browser/heat-pump.glyph';
const SITE = 'https://www.v10r.dev';

type Report = { stages: Record<string, { ok: boolean; detail: string }>; turns: number; zooms: number; frames: number };
const report = (target: Page | Frame) =>
	target.evaluate(() => (window as unknown as { v10rGlyphReport: Report }).v10rGlyphReport);

async function turnAndZoom(page: Page, target: Page | Frame) {
	const box = await target.locator('#glyph').boundingBox();
	if (!box) throw new Error('no canvas');
	await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
	await page.mouse.down();
	await page.mouse.move(box.x + box.width / 2 + 90, box.y + box.height / 2 + 20, { steps: 4 });
	await page.mouse.up();
	await page.mouse.wheel(0, -200);
	await target.locator('[data-zoom="1.25"]').click();
}

test('the viewer renders the embedded glyph with no request, and turns and zooms it', async ({ page }) => {
	const requests: string[] = [];
	page.on('request', (request) => requests.push(request.url()));
	await page.goto(`${BASE}.html`);
	await expect(page.locator('body')).toHaveAttribute('data-glyph-ready', '3d');
	expect(requests).toHaveLength(1);
	await turnAndZoom(page, page);
	const seen = await report(page);
	for (const stage of ['retrieve', 'parse', 'identity', 'render', 'interact'])
		expect(seen.stages[stage]?.ok, stage).toBe(true);
	expect(seen.stages.parse.detail).toContain('224 triangles');
	expect(seen.turns).toBeGreaterThan(0);
	expect(seen.zooms).toBeGreaterThanOrEqual(2);
});

for (const source of ['glb', 'gltf', 'mesh']) {
	test(`the viewer loads the published ${source} file, checks its SHA-256 and the geometry digest`, async ({
		page,
	}) => {
		await page.goto(`${BASE}.html?source=${source}`);
		await expect(page.locator('body')).toHaveAttribute('data-glyph-ready', '3d');
		const seen = await report(page);
		expect(seen.stages.retrieve.detail).toMatch(/^HTTP 200/);
		expect(seen.stages.integrity.detail).toContain('= published');
		expect(seen.stages.identity.ok).toBe(true);
		expect(seen.stages.render.ok).toBe(true);
	});
}

/** The guide's `html` code blocks: the self-contained viewer, then the fetching one. */
async function guideBlocks(page: Page): Promise<string[]> {
	const guide = await (await page.request.get(`${BASE}.md`)).text();
	return [...guide.matchAll(/```html\n([\s\S]*?)\n```/g)].map((match) => match[1]);
}

/** A block as a sandboxed preview: scripts only, opaque origin, no same-origin access. */
async function preview(page: Page, html: string): Promise<Frame> {
	// The embedding page has a real origin (an `about:blank` parent crashes headless Chromium here).
	await page.evaluate((doc) => {
		document.body.replaceChildren();
		const frame = document.createElement('iframe');
		frame.setAttribute('sandbox', 'allow-scripts');
		frame.style.cssText = 'width:560px;height:900px;border:0';
		frame.srcdoc = doc;
		document.body.append(frame);
	}, html);
	await expect.poll(() => page.frames().length).toBe(2);
	const frame = page.frames()[1];
	await expect(frame.locator('body')).toHaveAttribute('data-glyph-ready', /3d|failed/);
	return frame;
}

test('as a sandboxed preview, the self-contained block renders with no network at all', async ({ page }) => {
	const [selfContained] = await guideBlocks(page);
	await page.goto(`${BASE}.mesh.json`);
	const outside: string[] = [];
	await page.context().route('**/*', (route) => {
		outside.push(route.request().url());
		return route.abort();
	});
	const frame = await preview(page, selfContained);
	await turnAndZoom(page, frame);
	const seen = await report(frame);
	expect(seen.stages.render.ok).toBe(true);
	expect(seen.stages.identity.ok).toBe(true);
	expect(seen.stages.interact.ok).toBe(true);
	expect(outside).toEqual([]);
});

test('as a sandboxed preview, the fetching block loads the public GLB cross-origin, and says so when refused', async ({
	page,
	baseURL,
}) => {
	const [, fetching] = await guideBlocks(page);
	await page.goto(`${BASE}.mesh.json`);
	// The block names the file on v10r.dev; here the same path on the test server, which sends
	// the same CORS header (`access-control-allow-origin: *`). An opaque origin fetches cross-origin.
	const served = new URL(baseURL ?? '').origin;
	const allowed = await report(await preview(page, fetching.replaceAll(SITE, served)));
	expect(allowed.stages.retrieve.detail).toMatch(/^HTTP 200, model\/gltf-binary, 7116 bytes/);
	expect(allowed.stages.integrity.detail).toContain('= published');
	expect(allowed.stages.render.ok).toBe(true);

	// Nothing listens on port 9: the request never completes, as when a host refuses it.
	const refused = await report(await preview(page, fetching.replaceAll(SITE, 'http://127.0.0.1:9')));
	expect(refused.stages.load.ok).toBe(false);
	expect(refused.stages.load.detail).toContain('the request did not complete');
	expect(refused.stages.render).toBeUndefined();
});
