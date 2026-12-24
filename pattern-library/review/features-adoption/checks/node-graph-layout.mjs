import { contrast, expect, runChecks, shownColors } from '../../foundations-adoption/checks/harness.mjs';

const EDGES = ['app->ui', 'app->api', 'app->auth', 'ui->theme', 'api->db', 'api->auth', 'auth->db', 'db->driver'];
const NODES = [...new Set(EDGES.flatMap((edge) => edge.split('->')))];
const node = (page, id) => page.locator(`[data-node="${id}"]`);
const boxes = async (page) =>
	Object.fromEntries(await Promise.all(NODES.map(async (id) => [id, await node(page, id).boundingBox()])));
const middle = (box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
const distance = (one, other) => Math.hypot(one.x - other.x, one.y - other.y);
const status = async (page) => (await page.getByRole('status').allTextContents()).join(' ');

await runChecks('node-graph-layout', ({ success, failure }) => {
	success('every package is drawn once, with its name, and every need once', async ({ open }) => {
		const page = await open();
		expect((await page.locator('[data-node]').count()) === NODES.length, 'wrong number of nodes');
		for (const id of NODES) expect((await node(page, id).textContent()).includes(id), `${id} has no name`);
		const drawn = await page.locator('[data-edge]').evaluateAll((all) => all.map((edge) => edge.dataset.edge));
		expect([...drawn].sort().join() === [...EDGES].sort().join(), drawn.join());
	});
	success('a package is above everything it needs and nothing overlaps', async ({ open }) => {
		const at = await boxes(await open());
		for (const edge of EDGES) {
			const [from, to] = edge.split('->');
			expect(middle(at[from]).y < middle(at[to]).y - 5, `${from} is not above ${to}`);
		}
		for (const a of NODES)
			for (const b of NODES)
				if (a < b)
					expect(
						at[a].x + at[a].width <= at[b].x + 1 ||
							at[b].x + at[b].width <= at[a].x + 1 ||
							at[a].y + at[a].height <= at[b].y + 1 ||
							at[b].y + at[b].height <= at[a].y + 1,
						`${a} and ${b} overlap`,
					);
	});
	success('every line runs from the package to what it needs', async ({ open }) => {
		const page = await open();
		const at = await boxes(page);
		for (const edge of EDGES) {
			const [from, to] = edge.split('->').map((id) => middle(at[id]));
			const ends = await page.locator(`[data-edge="${edge}"]`).evaluate((element) => {
				const line = element.matches('path, line, polyline') ? element : element.querySelector('path, line, polyline');
				const place = line.getScreenCTM();
				const [first, last] = [0, line.getTotalLength()].map((l) => line.getPointAtLength(l).matrixTransform(place));
				return [first, last].map(({ x, y }) => ({ x, y }));
			});
			const [first, last] = ends;
			expect(distance(first, from) < distance(first, to), `${edge} starts at the wrong end`);
			expect(distance(last, to) < distance(last, from), `${edge} ends at the wrong end`);
		}
	});
	success('the drawing has a name and is in the page the server sends', async ({ open, get }) => {
		const page = await open();
		expect((await page.getByLabel('Package graph', { exact: true }).count()) >= 1, 'no accessible name');
		const html = await (await get('/')).text();
		expect(
			NODES.every((id) => html.includes(`data-node="${id}"`)),
			'the server sends no graph',
		);
	});
	success('a click and Enter both choose a package', async ({ open }) => {
		const page = await open();
		await node(page, 'api').click();
		let said = await status(page);
		expect(['api', 'db', 'auth'].every((id) => said.includes(id)) && !said.includes('theme'), `click: ${said}`);
		for (let i = 0; i < 30; i++) {
			await page.keyboard.press('Tab');
			const reached = await page.evaluate(() => {
				const active = document.activeElement;
				return (active.closest('[data-node]') ?? active.querySelector?.('[data-node]'))?.dataset.node;
			});
			if (reached === 'ui') break;
			if (i === 29) throw new Error('the keyboard never reaches "ui"');
		}
		await page.keyboard.press('Enter');
		said = await status(page);
		expect(said.includes('ui') && said.includes('theme') && !said.includes('auth'), `Enter: ${said}`);
	});
	success('names are readable in light and dark', async ({ open }) => {
		for (const colorScheme of ['light', 'dark']) {
			const page = await open('/', { colorScheme });
			const { ground } = await shownColors(page, 'body');
			const bright = ground.reduce((sum, channel) => sum + channel, 0) / 3;
			expect(colorScheme === 'light' ? bright > 128 : bright < 128, `${colorScheme} page is ${ground}`);
			const ink = await page.locator('[data-node] text, [data-node] :not(:has(*))').evaluateAll((all) => {
				const text = all.find((element) => element.textContent.trim() && element.localName !== 'title');
				const shape = text.closest('[data-node]').querySelector('rect, circle, ellipse, path, polygon');
				const canvas = document.createElement('canvas');
				const pen = canvas.getContext('2d', { willReadFrequently: true });
				const read = (color, opacity) => {
					pen.clearRect(0, 0, 1, 1);
					pen.fillStyle = color;
					pen.fillRect(0, 0, 1, 1);
					const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data;
					return [r, g, b, (a / 255) * Number(opacity)];
				};
				const textStyle = getComputedStyle(text);
				const shapeStyle = shape && getComputedStyle(shape);
				const [textBox, shapeBox] = [text, shape].map((element) => element?.getBoundingClientRect());
				const inside =
					shape &&
					textBox.left >= shapeBox.left - 1 &&
					textBox.right <= shapeBox.right + 1 &&
					textBox.top < shapeBox.bottom &&
					textBox.bottom > shapeBox.top;
				return {
					text: read(text instanceof SVGElement ? textStyle.fill : textStyle.color, textStyle.opacity),
					shape: inside && shapeStyle.fill !== 'none' ? read(shapeStyle.fill, shapeStyle.fillOpacity) : null,
				};
			});
			const over = ([r, g, b, a], below) => [r, g, b].map((channel, i) => channel * a + below[i] * (1 - a));
			const behind = ink.shape ? over(ink.shape, ground) : ground;
			const ratio = contrast(over(ink.text, behind), behind);
			expect(ratio >= 4.5, `${colorScheme}: ${ratio.toFixed(2)}`);
		}
	});
	success('it fits a phone', async ({ open }) => {
		const page = await open('/', { viewport: { width: 360, height: 740 } });
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the page scrolls sideways');
		await node(page, 'app').scrollIntoViewIfNeeded();
		await node(page, 'app').click();
		expect((await status(page)).includes('app'), 'a tap chooses nothing');
	});
	failure('an empty project says so', async ({ open }) => {
		const page = await open('/?data=empty');
		const words = await page.locator('body').innerText();
		expect((await page.locator('[data-node]').count()) === 0, 'it draws nodes');
		expect(/no |empty|nothing/i.test(words), `it says "${words.slice(0, 80)}"`);
	});
	failure('needs in a circle are explained, not a crash', async ({ open, get }) => {
		expect((await get('/?data=cycle')).status < 500, 'server error');
		const errors = [];
		const page = await open();
		page.on('pageerror', (error) => errors.push(error.message));
		await page.goto(`${page.url().split('?')[0]}?data=cycle`);
		await page.waitForTimeout(300);
		const words = await page.locator('body').innerText();
		expect(/cycl|circ|loop/i.test(words), `it says "${words.slice(0, 80)}"`);
		expect(errors.length === 0, errors.join());
	});
});
