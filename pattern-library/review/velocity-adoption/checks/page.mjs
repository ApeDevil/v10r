import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const TYPES = {
	'.html': 'text/html',
	'.js': 'text/javascript',
	'.json': 'application/json',
	'.css': 'text/css',
	'.wasm': 'application/wasm',
};

export async function serve(folder) {
	const asked = [];
	const server = createServer((request, response) => {
		const path = normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname));
		asked.push(path);
		const file = join(folder, path.endsWith('/') ? `${path}index.html` : path);
		if (!existsSync(file) || !statSync(file).isFile()) return response.writeHead(404).end();
		response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
		createReadStream(file).pipe(response);
	});
	await new Promise((done) => server.listen(0, '127.0.0.1', done));
	return { address: `http://127.0.0.1:${server.address().port}`, asked, stop: () => server.close() };
}

export async function withPage(folder, { slowdown = 1, prepare, path = '/' } = {}, use) {
	const site = await serve(folder);
	const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
	try {
		const page = await browser.newPage();
		const errors = [];
		page.on('pageerror', (error) => errors.push(error.message));
		await prepare?.(page);
		const devtools = await page.context().newCDPSession(page);
		if (slowdown > 1) await devtools.send('Emulation.setCPUThrottlingRate', { rate: slowdown });
		await page.goto(site.address + path);
		return await use({ page, devtools, errors, asked: site.asked });
	} finally {
		await browser.close();
		site.stop();
	}
}
