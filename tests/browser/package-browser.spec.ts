import { expect, type Frame, type Page, test } from '@playwright/test';

/**
 * The package browser (C3D-02, `package-browser.ts`): the whole product browser as one interactive
 * 3D view built from the experience package. Real WebGL (SwiftShader), real pointer input:
 * a glyph is selected by pressing on its triangles, never by calling the runtime's moves. The
 * preview specs put the guide's code block into a sandboxed `srcdoc` frame with an opaque origin —
 * the shape of a chat host's HTML preview — which is a local simulation, not a host: what ChatGPT
 * does is recorded by a person (docs/blueprint/experiences/connectionless-product-browser-3d.md).
 */

const DIR = '/showcases/3d/product-browser';
const SITE = 'https://www.v10r.dev';
const GITHUB = 'https://raw.githubusercontent.com/ApeDevil/v10r/main/static';
const PATH = [
	'heat-pump',
	'heat-pump/air-to-water',
	'heat-pump/air-to-water/split',
	'heat-pump/air-to-water/split/indoor-unit',
];

type Report = {
	stages: Record<string, { ok: boolean; detail: string }>;
	events: string[];
	frames: number;
	turns: number;
	zooms: number;
	picks: number;
	moves: number;
	readbacks: number;
	view: { yaw: number; pitch: number; zoom: number };
	aim: (key: string) => { x: number; y: number } | null;
};
const report = (target: Page | Frame) =>
	// The report's `aim` is a function: JSON leaves it out.
	target.evaluate(
		() =>
			JSON.parse(JSON.stringify((window as unknown as { v10rBrowserReport: Report }).v10rBrowserReport)) as Omit<
				Report,
				'aim'
			>,
	);
const current = async (target: Page | Frame) => (await report(target)).stages.state?.detail ?? '';
const ready = (target: Page | Frame) =>
	expect(target.locator('body')).toHaveAttribute('data-browser-ready', /3d|failed/, { timeout: 60_000 });

/** Press on the glyph of `key` where its own triangles are, as a person would, and wait for the move to settle. */
async function pressGlyph(page: Page, target: Page | Frame, key: string) {
	await expect
		.poll(() =>
			target.evaluate(
				(k) => (window as unknown as { v10rBrowserReport: Report }).v10rBrowserReport.aim(k) !== null,
				key,
			),
		)
		.toBe(true);
	const aim = await target.evaluate(
		(k) => (window as unknown as { v10rBrowserReport: Report }).v10rBrowserReport.aim(k),
		key,
	);
	const box = await target.locator('#stage').boundingBox();
	if (!aim || !box) throw new Error(`no glyph to press for ${key}`);
	await page.mouse.click(box.x + aim.x, box.y + aim.y);
	await expect.poll(() => current(target)).toContain(`class ${key} `);
}

async function walkThePath(page: Page, target: Page | Frame) {
	for (const key of PATH) await pressGlyph(page, target, key);
	const seen = await report(target);
	expect(seen.stages.state.detail).toContain('Heat Pump › Air-to-Water › Split › Indoor Unit');
	expect(seen.stages.state.detail).toContain(`${SITE}${DIR}/heat-pump/air-to-water/split/indoor-unit`);
	expect(seen.events.filter((event) => event.startsWith('open by glyph'))).toHaveLength(PATH.length);
}

test('the served browser loads the package, verifies it and walks the path by pressing the models', async ({
	page,
}) => {
	await page.goto(`${DIR}/package-browser.html`);
	await ready(page);
	const seen = await report(page);
	for (const stage of ['retrieve', 'integrity', 'parse', 'identity', 'render', 'state'])
		expect(seen.stages[stage]?.ok, `${stage}: ${seen.stages[stage]?.detail}`).toBe(true);
	expect(seen.stages.integrity.detail).toContain('= published');
	expect(seen.stages.parse.detail).toContain('16 glyph models, 8228 triangles; 19 classes');
	expect(seen.stages.identity.detail).toBe('16 of 16 glyph geometry digests = package (kernel)');

	await walkThePath(page, page);
	await expect(page.locator('#continue')).toHaveAttribute(
		'href',
		`${SITE}${DIR}/heat-pump/air-to-water/split/indoor-unit`,
	);
	await expect(page.locator('#trail [aria-current]')).toHaveText('Indoor Unit');

	// Up, back, a trail step and a glyph of the trail: the same moves as on the website.
	await page.locator('[data-act=up]').click();
	await expect.poll(() => current(page)).toContain('class heat-pump/air-to-water/split ');
	await page.locator('[data-act=back]').click();
	await expect.poll(() => current(page)).toContain('class heat-pump/air-to-water/split/indoor-unit ');
	await page.locator('#trail [data-trail="heat-pump/air-to-water"]').click();
	await expect.poll(() => current(page)).toContain('class heat-pump/air-to-water ');
	await pressGlyph(page, page, 'heat-pump');
	await page.locator('#labels [data-class="heat-pump/brine-to-water"]').click();
	await expect.poll(() => current(page)).toContain('class heat-pump/brine-to-water ');
	expect((await report(page)).stages.render.ok).toBe(true);
});

test('turning and zooming change the camera, and a drag is not a selection', async ({ page }) => {
	await page.goto(`${DIR}/package-browser.html?class=heat-pump/air-to-water`);
	await ready(page);
	const box = await page.locator('#stage').boundingBox();
	if (!box) throw new Error('no canvas');
	const before = await report(page);
	// A point inside the viewport: a wide stage can be taller than the window.
	const y = box.y + Math.min(box.height / 2, 300);
	await page.mouse.move(box.x + box.width / 2, y);
	await page.mouse.down();
	await page.mouse.move(box.x + box.width / 2 + 120, y + 30, { steps: 8 });
	await page.mouse.up();
	await page.mouse.wheel(0, -200);
	await page.locator('[data-zoom="1.25"]').click();
	await page.locator('#stage').focus();
	await page.keyboard.press('ArrowLeft');
	await expect.poll(async () => (await report(page)).zooms).toBeGreaterThanOrEqual(2);
	const after = await report(page);
	expect(after.view.yaw).not.toBe(before.view?.yaw ?? 0.785);
	expect(after.view.zoom).toBeGreaterThan(1);
	expect(after.stages.interact.ok).toBe(true);
	expect(after.moves).toBe(before.moves);
	expect(await current(page)).toContain('class heat-pump/air-to-water ');
	// Even turned and zoomed, pressing a model still finds it by its triangles.
	await pressGlyph(page, page, 'heat-pump/air-to-water/outdoor-monobloc');
	await page.locator('[data-act=reset]').click();
	await expect.poll(async () => (await report(page)).view.zoom).toBe(1);
});

test('every class opens and every kind and trail step on its stage can be pressed', async ({ page }) => {
	await page.goto(`${DIR}/experience.json`);
	const description = (await page.evaluate(() => document.body.innerText).then(JSON.parse)) as {
		classes: { id: string; layout: { wide: { items: { key: string }[] } } }[];
	};
	for (const id of ['', ...description.classes.map((entry) => entry.id)]) {
		await page.goto(`${DIR}/package-browser.html?class=${encodeURIComponent(id)}`);
		await ready(page);
		const seen = await report(page);
		expect(seen.stages.render.ok, id).toBe(true);
		expect(seen.stages.state.detail).toContain(`class ${id || '(entry)'} `);
		const keys = (id === '' ? [] : (description.classes.find((entry) => entry.id === id)?.layout.wide.items ?? []))
			.map((item) => item.key)
			.filter((key) => key !== id);
		for (const key of keys) {
			const aim = await page.evaluate(
				(k) => (window as unknown as { v10rBrowserReport: Report }).v10rBrowserReport.aim(k),
				key,
			);
			expect(aim, `${key} on the stage of ${id}`).not.toBeNull();
		}
	}
});

test('the render check reads back once per settled state, never while turning (#55 P1)', async ({ page }) => {
	await page.addInitScript(() => {
		const counted = window as unknown as { readPixelsCalls: number };
		counted.readPixelsCalls = 0;
		const original = WebGLRenderingContext.prototype.readPixels;
		WebGLRenderingContext.prototype.readPixels = function (...args: Parameters<typeof original>) {
			counted.readPixelsCalls++;
			return original.apply(this, args);
		};
	});
	await page.goto(`${DIR}/package-browser.html?class=heat-pump`);
	await ready(page);
	const box = await page.locator('#stage').boundingBox();
	if (!box) throw new Error('no canvas');
	await page.mouse.move(box.x + 200, box.y + 200);
	await page.mouse.down();
	for (let step = 0; step < 60; step++) await page.mouse.move(box.x + 200 + step * 3, box.y + 200 + (step % 7));
	await page.mouse.up();
	for (let step = 0; step < 30; step++) await page.mouse.move(box.x + 10 + step * 9, box.y + 40 + step * 4);
	await expect.poll(async () => (await report(page)).turns).toBeGreaterThan(10);
	const calls = await page.evaluate(() => (window as unknown as { readPixelsCalls: number }).readPixelsCalls);
	const seen = await report(page);
	expect(calls).toBe(1);
	expect(seen.readbacks).toBe(1);
});

test('with reduced motion a move settles at once', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.goto(`${DIR}/package-browser.html`);
	await ready(page);
	const before = (await report(page)).frames;
	await pressGlyph(page, page, 'heat-pump');
	await expect.poll(async () => (await report(page)).readbacks).toBe(2);
	expect((await report(page)).frames - before).toBeLessThanOrEqual(3);
});

/** A code block of the guide: `launch` is the compact launch (first), `document` the full document. */
async function guideDocument(page: Page, which: 'launch' | 'document' = 'document'): Promise<string> {
	const guide = await (await page.request.get(`${DIR}/package-browser.md`)).text();
	const blocks = [...guide.matchAll(/```html\n([\s\S]*?)\n```/g)].map((block) => block[1]);
	const block = which === 'launch' ? blocks[0] : blocks.at(-1);
	if (blocks.length !== 2 || !block) throw new Error('the guide has not the two html blocks');
	return block;
}

/** A block as a sandboxed preview: scripts only, opaque origin, no same-origin access. */
async function preview(page: Page, html: string): Promise<Frame> {
	await page.evaluate((doc) => {
		document.body.replaceChildren();
		const frame = document.createElement('iframe');
		frame.setAttribute('sandbox', 'allow-scripts');
		frame.style.cssText = 'width:680px;height:1300px;border:0';
		frame.srcdoc = doc;
		document.body.append(frame);
	}, html);
	await expect.poll(() => page.frames().length).toBe(2);
	const frame = page.frames()[1];
	await ready(frame);
	return frame;
}

test('as a sandboxed preview, the guide document loads the public package cross-origin and is browsed by pressing', async ({
	page,
	baseURL,
}) => {
	const document = await guideDocument(page);
	await page.goto(`${DIR}/classes.md`);
	const origin = new URL(baseURL ?? '').origin;
	// The block names the package on v10r.dev; here the same path on the test server, which sends
	// the same CORS header (`access-control-allow-origin: *`).
	const frame = await preview(page, document.replaceAll(SITE, origin));
	const seen = await report(frame);
	expect(seen.stages.retrieve.detail).toContain(`from ${origin}${DIR}/experience.json (www.v10r.dev)`);
	expect(seen.stages.identity.ok).toBe(true);
	expect(seen.stages.render.ok).toBe(true);
	await walkThePath(page, frame);
});

test('as a sandboxed preview, the document falls back to the second source, and says so when none answers', async ({
	page,
	baseURL,
}) => {
	const document = await guideDocument(page);
	await page.goto(`${DIR}/classes.md`);
	const origin = new URL(baseURL ?? '').origin;
	// The site refused (nothing listens on port 9); the GitHub copy answers (here: the test server).
	const fallback = await report(
		await preview(page, document.replaceAll(SITE, 'http://127.0.0.1:9').replaceAll(GITHUB, origin)),
	);
	expect(fallback.stages.retrieve.detail).toContain('(GitHub ApeDevil/v10r (main))');
	expect(fallback.stages.retrieve.detail).toContain('www.v10r.dev: the request for http://127.0.0.1:9');
	expect(fallback.stages.integrity.detail).toContain('= published');
	expect(fallback.stages.render.ok).toBe(true);

	const refused = await report(
		await preview(page, document.replaceAll(SITE, 'http://127.0.0.1:9').replaceAll(GITHUB, 'http://127.0.0.1:9')),
	);
	expect(refused.stages.load.ok).toBe(false);
	expect(refused.stages.load.detail).toContain('no source answered');
	expect(refused.stages.render).toBeUndefined();
});

test('as a sandboxed preview, the compact launch runs the published script under SRI and is browsed by pressing (#59)', async ({
	page,
	baseURL,
}) => {
	const launch = await guideDocument(page, 'launch');
	expect(launch.length).toBeLessThan(1024);
	await page.goto(`${DIR}/classes.md`);
	const origin = new URL(baseURL ?? '').origin;
	// The launch names the script on v10r.dev; here the same path on the test server.
	const frame = await preview(page, launch.replaceAll(SITE, origin));
	const seen = await report(frame);
	expect(seen.stages.retrieve.detail).toContain(`from ${origin}${DIR}/experience.json (www.v10r.dev)`);
	expect(seen.stages.integrity.detail).toContain('= published');
	expect(seen.stages.identity.ok).toBe(true);
	expect(seen.stages.render.ok).toBe(true);
	await walkThePath(page, frame);
	await frame.locator('[data-act=up]').click();
	await expect.poll(() => current(frame)).toContain('class heat-pump/air-to-water/split ');
	await frame.locator('[data-act=back]').click();
	await expect.poll(() => current(frame)).toContain('class heat-pump/air-to-water/split/indoor-unit ');
});

test('as a sandboxed preview, a compact launch whose script differs runs nothing and points to the full document (#59)', async ({
	page,
	baseURL,
}) => {
	const launch = await guideDocument(page, 'launch');
	await page.goto(`${DIR}/classes.md`);
	const origin = new URL(baseURL ?? '').origin;
	const tampered = launch
		.replaceAll(SITE, origin)
		.replace(/integrity="sha384-[^"]+"/, `integrity="sha384-${'A'.repeat(64)}"`);
	await page.evaluate((doc) => {
		document.body.replaceChildren();
		const frame = document.createElement('iframe');
		frame.setAttribute('sandbox', 'allow-scripts');
		frame.srcdoc = doc;
		document.body.append(frame);
	}, tampered);
	await expect.poll(() => page.frames().length).toBe(2);
	const frame = page.frames()[1];
	await expect(frame.locator('body')).toContainText('did not load', { timeout: 30_000 });
	await expect(frame.locator('body')).toContainText('package-browser.md');
	expect(await frame.locator('#stage').count()).toBe(0);
});
