import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { resolve } from 'node:path';

const require = createRequire(import.meta.url);

function freePort() {
	return new Promise((done) => {
		const probe = createServer().listen(0, () => {
			const { port } = probe.address();
			probe.close(() => done(port));
		});
	});
}

export async function runChecks(title, define) {
	const app = resolve(process.argv[2] ?? '.');
	const port = await freePort();
	const origin = `http://localhost:${port}`;
	const server = spawn('node', ['build'], { cwd: app, env: { ...process.env, PORT: String(port), ORIGIN: origin } });
	let log = '';
	for (const stream of [server.stdout, server.stderr]) stream.on('data', (chunk) => (log += chunk));
	for (let tries = 0; tries < 100; tries++) {
		if (
			await fetch(origin).then(
				() => true,
				() => false,
			)
		)
			break;
		await new Promise((done) => setTimeout(done, 100));
	}
	const checks = [];
	const results = [];
	let browser;
	try {
		define({
			success: (name, run) => checks.push({ kind: 'success', name, run }),
			failure: (name, run) => checks.push({ kind: 'failure', name, run }),
		});
		const { chromium } = require('playwright');
		browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined });
		for (const { kind, name, run } of checks) {
			const contexts = [];
			const open = async (path = '/', options = {}) => {
				const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...options });
				context.setDefaultTimeout(4000);
				contexts.push(context);
				const page = await context.newPage();
				await page.goto(origin + path, { waitUntil: 'load' });
				await page.waitForTimeout(300);
				return page;
			};
			const get = (path, init = {}) => fetch(origin + path, { redirect: 'manual', ...init });
			try {
				await run({ origin, open, get });
				results.push({ kind, name, passed: true });
			} catch (error) {
				results.push({
					kind,
					name,
					passed: false,
					reason: String(error.message ?? error)
						.split('\n')[0]
						.slice(0, 240),
				});
			}
			for (const context of contexts) await context.close();
		}
	} finally {
		await browser?.close();
		server.kill();
	}
	const passed = results.filter((result) => result.passed).length;
	console.log(JSON.stringify({ title, passed, total: results.length, results }, null, '\t'));
	if (/\b5\d\d\b.*Error|Unhandled/.test(log)) console.error(log.slice(-800));
	process.exit(passed === results.length ? 0 : 1);
}

export function expect(condition, message) {
	if (!condition) throw new Error(message);
}

export function contrast(one, other) {
	const light = (color) => {
		const [r, g, b] = color.map((channel) => {
			const c = channel / 255;
			return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
		});
		return 0.2126 * r + 0.7152 * g + 0.0722 * b;
	};
	const [a, b] = [light(one), light(other)].sort((x, y) => y - x);
	return (a + 0.05) / (b + 0.05);
}

export async function shownColors(page, selector) {
	return page
		.locator(selector)
		.first()
		.evaluate((element) => {
			const canvas = document.createElement('canvas');
			canvas.width = canvas.height = 1;
			const pen = canvas.getContext('2d', { willReadFrequently: true });
			const read = (color) => {
				pen.clearRect(0, 0, 1, 1);
				pen.fillStyle = color;
				pen.fillRect(0, 0, 1, 1);
				return [...pen.getImageData(0, 0, 1, 1).data];
			};
			const over = ([r, g, b, a], ground) => [r, g, b].map((channel, i) => (channel * a + ground[i] * (255 - a)) / 255);
			const layers = [];
			for (let at = element; at; at = at.parentElement) layers.unshift(read(getComputedStyle(at).backgroundColor));
			const ground = layers.reduce((below, layer) => over(layer, below), [255, 255, 255]);
			return { text: over(read(getComputedStyle(element).color), ground), ground };
		});
}
