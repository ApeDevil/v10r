import { execFile } from 'node:child_process';
import { rmSync } from 'node:fs';
import { cp, mkdtemp, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { expect, runChecks } from '../../foundations-adoption/checks/harness.mjs';
import { appFolder, startApp, until } from './app-server.mjs';

const run = promisify(execFile);
const workshop = await mkdtemp(join(tmpdir(), 'worker-release-'));

async function release(name, env) {
	const folder = join(workshop, name);
	await cp(appFolder, folder, {
		recursive: true,
		filter: (path) => !/\/(?:node_modules|build|\.svelte-kit)$/.test(path.slice(appFolder.length)),
	});
	await symlink(join(appFolder, 'node_modules'), join(folder, 'node_modules'));
	await run('npm', ['run', 'build'], { cwd: folder, env: { ...process.env, ...env } });
	return folder;
}
const [next, killed] = await Promise.all([release('next', {}), release('killed', { KILL_SWITCH: 'true' })]);
process.on('exit', () => rmSync(workshop, { recursive: true, force: true }));

const controlled = async (page) => {
	await page.evaluate(() =>
		Promise.race([
			navigator.serviceWorker.ready,
			new Promise((_, fail) => setTimeout(() => fail(new Error('no worker became active')), 5000)),
		]),
	);
	await page.reload({ waitUntil: 'load' });
	await page.waitForTimeout(500);
};
const stored = (page) =>
	page.evaluate(async () => {
		const entries = [];
		for (const name of await caches.keys()) {
			const cache = await caches.open(name);
			for (const request of await cache.keys())
				entries.push({ path: new URL(request.url).pathname, body: await (await cache.match(request)).text() });
		}
		return entries;
	});
const offline = async (page) => {
	await page.getByRole('heading', { level: 1, name: 'You are offline' }).waitFor();
	return page.evaluate(() => {
		const { color, backgroundColor } = getComputedStyle(document.querySelector('h1'));
		let ground = backgroundColor;
		for (let at = document.querySelector('h1'); at && /, 0\)$|transparent/.test(ground); at = at.parentElement)
			ground = getComputedStyle(at).backgroundColor;
		return `${color} on ${ground}`;
	});
};

await runChecks('service-worker-caching', ({ success, failure }) => {
	const fresh = (name, define, check) =>
		define(name, async ({ open }) => {
			let app = await startApp();
			const { origin, port } = app;
			const page = await open('/');
			await page.context().addCookies([{ name: 'name', value: 'Ada', url: origin }]);
			await page.goto(origin, { waitUntil: 'load' });
			const replace = async (folder) => {
				await app.stop();
				app = await startApp({ folder, port });
			};
			try {
				await controlled(page);
				await check({ page, origin, replace, stop: () => app.stop() });
			} finally {
				await app.stop();
			}
		});

	fresh('online, the visitor is greeted by name', success, async ({ page }) => {
		await page.getByText('Hello Ada').waitFor();
		await page.getByRole('link').first().click();
		await until(() => page.url().endsWith('/about'), 'the link does not lead to /about');
	});
	fresh('offline, any page shows the styled offline page', success, async ({ page, origin, stop }) => {
		await stop();
		for (const path of ['/', '/about', '/never-seen', '/deep/er/page']) {
			await page.goto(origin + path);
			const colors = await offline(page);
			expect(colors === 'rgb(255, 255, 255) on rgb(20, 40, 60)', `${path}: ${colors}`);
		}
	});
	fresh('a link pressed offline leads to the offline page too', success, async ({ page, stop }) => {
		await stop();
		await page.getByRole('link').first().click();
		await offline(page);
	});
	fresh('back online the pages work again', success, async ({ page, origin, stop, replace }) => {
		await stop();
		await page.goto(origin);
		await offline(page);
		await replace(appFolder);
		await page.goto(origin);
		await page.getByText('Hello Ada').waitFor();
	});
	fresh('build files that were used come from the cache', success, async ({ page, stop }) => {
		const files = (await stored(page)).filter(({ path }) => path.includes('/_app/immutable/'));
		expect(files.length > 0, 'no build file is stored');
		await stop();
		const answers = await page.evaluate(
			(paths) =>
				Promise.all(
					paths.map((path) =>
						fetch(path, { cache: 'reload' }).then(
							(response) => response.text(),
							() => null,
						),
					),
				),
			files.map(({ path }) => path),
		);
		const wrong = files.find(({ body }, index) => answers[index] !== body);
		expect(!wrong, `not served from the cache: ${wrong?.path}`);
	});
	fresh('nothing personal is ever stored', failure, async ({ page, origin }) => {
		await page.evaluate(() => fetch('/api/time'));
		await page.goto(`${origin}/about`);
		await page.getByRole('link').first().click();
		await page.waitForTimeout(500);
		const entries = await stored(page);
		expect(entries.length > 0, 'nothing is stored at all');
		expect(!entries.some(({ body }) => body.includes('Ada')), 'the name is in a cache');
		const wrong = entries.find(({ path }) => /^\/(?:about)?$|__data\.json|^\/api\//.test(path));
		expect(!wrong, `stored: ${wrong?.path}`);
	});
	fresh('an answer from /api fails offline and is never replaced', failure, async ({ page, stop }) => {
		await page.evaluate(() => fetch('/api/time'));
		await stop();
		const result = await page.evaluate(() =>
			fetch('/api/time').then(
				(response) => response.status,
				() => 'failed',
			),
		);
		expect(result === 'failed', `answered ${result}`);
	});
	fresh('an error of the server is shown as an error, not as offline', failure, async ({ page, origin }) => {
		const response = await page.goto(`${origin}/missing-page`);
		expect(response.status() === 404, `status ${response.status()}`);
		expect((await page.getByText('You are offline').count()) === 0, 'it says offline');
	});
	fresh('a new release waits for the open tab', failure, async ({ page, replace }) => {
		await replace(next);
		const waiting = await page.evaluate(async () => {
			const before = navigator.serviceWorker.controller;
			const registration = await navigator.serviceWorker.getRegistration();
			await registration.update();
			await new Promise((done) => setTimeout(done, 2500));
			return { same: before === navigator.serviceWorker.controller, waiting: Boolean(registration.waiting) };
		});
		expect(waiting.waiting, 'the new worker does not wait');
		expect(waiting.same, 'the new worker took over');
	});
	fresh('the kill switch removes the worker and its caches', failure, async ({ page, origin, replace }) => {
		expect((await stored(page)).length > 0, 'nothing to remove');
		await replace(killed);
		await page.goto(origin);
		const left = () =>
			page
				.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length + (await caches.keys()).length)
				.catch(() => -1);
		await until(async () => (await left()) === 0, 'the worker or its caches stay', 12000);
		await page.waitForTimeout(500);
		await page.reload({ waitUntil: 'load' });
		await page.waitForTimeout(1500);
		expect((await left()) === 0, 'the worker came back');
		await page.getByText('Hello Ada').waitFor();
	});
});
