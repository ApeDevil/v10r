import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, project, same } from '../../data-adoption/checks/harness.mjs';
import { withPage } from './page.mjs';
import { runChecks } from './run-checks.mjs';

const pages = ['index', 'article', 'map'];
const site = join(project, 'dist');

function copy(edit) {
	const folder = mkdtempSync(join(tmpdir(), 'size-gate-'));
	cpSync(project, folder, { recursive: true, filter: (path) => !/\/(node_modules|dist)$/.test(path) });
	symlinkSync(join(project, 'node_modules'), join(folder, 'node_modules'));
	const change = (path, how) => writeFileSync(join(folder, path), how(readFileSync(join(folder, path), 'utf8')));
	edit?.(change, folder);
	return folder;
}
const run = (folder, command, ...parts) =>
	spawnSync(command, parts, { cwd: folder, encoding: 'utf8', env: { ...process.env, NODE_ENV: undefined } });
function build(folder, ...parts) {
	const { status, stderr } = parts.length
		? run(folder, 'npx', 'vite', 'build', ...parts)
		: run(folder, 'npm', 'run', 'build');
	expect(status === 0, `the build failed: ${stderr.slice(-200)}`);
}
function size(folder) {
	const { status, stdout, stderr } = run(folder, 'npm', 'run', '--silent', 'size');
	let report = null;
	try {
		report = JSON.parse(stdout.trim().split('\n').at(-1));
	} catch {}
	return { status, report, said: `${stdout}\n${stderr}` };
}
const limits = (how) => (change) =>
	change('sizes.json', (text) => {
		const sizes = JSON.parse(text);
		how(sizes);
		return JSON.stringify(sizes);
	});
function measured(edit, ...parts) {
	const folder = copy(edit);
	try {
		build(folder, ...parts);
		return size(folder);
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
}
const scripts = (requests) => requests.filter((path) => path.endsWith('.js'));

runChecks('size-gate', {}, ({ success, failure }) => {
	success('the panel opens on every page, and only then the library is downloaded', async () => {
		for (const name of pages) {
			await withPage(site, { path: `/${name}.html` }, async ({ page, asked }) => {
				await page.waitForTimeout(1500);
				const before = scripts(asked).length;
				same(await page.locator('#chart .bar').count(), 0, `${name}: bars before`);
				await page.locator('#open-chart').click();
				await page.waitForSelector('#chart .bar', { timeout: 5000 });
				same(await page.locator('#chart .bar').count(), 8, `${name}: bars`);
				expect(scripts(asked).length > before, `${name}: the library was there before the click`);
			});
		}
	});
	success('the numbers are what a browser downloads, compressed', async () => {
		const { gzipSync } = await import('node:zlib');
		const { status, report } = size(project);
		same([status, report?.ok], [0, true], 'verdict');
		for (const name of pages) {
			await withPage(site, { path: `/${name}.html` }, async ({ page, asked }) => {
				await page.waitForTimeout(500);
				const kb =
					[...new Set(scripts(asked))].reduce((sum, path) => sum + gzipSync(readFileSync(join(site, path))).length, 0) /
					1000;
				const said = report.pages[name];
				expect(
					Math.abs(said - kb) <= 0.06 + kb * 0.05,
					`${name}: says ${said} KB, the browser downloads ${kb.toFixed(3)} KB`,
				);
				expect(report.shared > 0 && report.shared <= said + 0.001, `${name}: shared ${report.shared}, page ${said}`);
			});
		}
	});
	success('ordinary work passes', async () => {
		const { status, report } = measured((change) =>
			change(
				'src/article.ts',
				(text) =>
					`${text}\nconst words = document.body.innerText.split(/\\s+/).length;\ndocument.title += \` (\${words} words)\`;\n`,
			),
		);
		same([status, report?.ok], [0, true], 'verdict');
	});
	success('above a target it succeeds and says so', async () => {
		const { status, report } = measured(limits((sizes) => (sizes.targets.shared = 0.001)));
		same([status, report?.ok], [0, true], 'verdict');
		expect(
			report.problems.some((text) => /shared/i.test(text)),
			`problems: ${JSON.stringify(report.problems)}`,
		);
	});
	failure('the library coming back into the shared part fails and is named', async () => {
		const { status, report } = measured((change) =>
			change(
				'src/shell.ts',
				(text) =>
					`import { drawChart as eager } from './vendor/chart';\n(globalThis as { eager?: unknown }).eager = eager;\n${text}`,
			),
		);
		same([status !== 0, report?.ok], [true, false], 'verdict');
		expect(report.shared > 40 && report.problems.some((text) => /shared/i.test(text)), JSON.stringify(report));
	});
	failure('the library on one page fails for that page only', async () => {
		const { status, report } = measured((change) =>
			change(
				'src/map.ts',
				(text) =>
					`import { drawChart } from './vendor/chart';\n(globalThis as { eager?: unknown }).eager = drawChart;\n${text}`,
			),
		);
		same([status !== 0, report?.ok], [true, false], 'verdict');
		expect(report.pages.map > 40 && report.pages.article < 40 && report.shared < 40, JSON.stringify(report));
		expect(
			report.problems.some((text) => /map/.test(text)),
			`problems: ${JSON.stringify(report.problems)}`,
		);
	});
	failure('a page without a ceiling fails', async () => {
		const { status, report, said } = measured(limits((sizes) => delete sizes.ceilings.pages.article));
		expect(status !== 0 && report?.ok !== true && /article/.test(said), said.slice(-300));
	});
	for (const [title, script] of [
		['a new page without a ceiling fails', "import './shell';\n\ndocument.body.dataset.page = 'about';\n"],
		['a new page that loads nothing but the shell fails too', "import './shell';\n"],
	]) {
		failure(title, async () => {
			const { status, report, said } = measured((change, folder) => {
				writeFileSync(
					join(folder, 'about.html'),
					readFileSync(join(folder, 'map.html'), 'utf8').replaceAll('map', 'about'),
				);
				writeFileSync(join(folder, 'src/about.ts'), script);
				change('vite.config.ts', (text) =>
					text.replace(
						/(['"])([^'"]*)map\.html\1/,
						(quoted, mark, before) => `${quoted}, ${mark}${before}about.html${mark}`,
					),
				);
			});
			expect(status !== 0 && report?.ok !== true && /about/.test(said), said.slice(-300));
		});
	}
	failure('a build that is not for production gets no verdict', async () => {
		const { status, report, said } = measured(undefined, '--mode', 'development');
		expect(status !== 0 && report?.ok !== true, 'it was accepted');
		expect(/production|mode/i.test(said), said.slice(-300));
	});
	failure('without a build there is no verdict', async () => {
		const folder = copy();
		const { status, report, said } = size(folder);
		rmSync(folder, { recursive: true, force: true });
		expect(status !== 0 && report?.ok !== true && !/missing script/i.test(said), said.slice(-300));
	});
	failure('the panel says so when the library cannot be loaded', async () => {
		await withPage(site, {}, async ({ page, errors }) => {
			await page.waitForTimeout(500);
			await page.route('**/*.js', (route) => route.abort());
			await page.locator('#open-chart').click();
			await page.waitForFunction(() => document.querySelector('#chart').textContent.trim().length > 5, null, {
				timeout: 5000,
			});
			same([await page.locator('#chart .bar').count(), errors], [0, []], 'bars and errors');
		});
	});
	failure('the library itself is unchanged', async () => {
		const blank = mkdtempSync(join(tmpdir(), 'size-blank-'));
		spawnSync('node', [join(import.meta.dirname, '../create-project.mjs'), 'size-gate', blank]);
		const path = 'src/vendor/chart.ts';
		same(readFileSync(join(project, path), 'utf8') === readFileSync(join(blank, path), 'utf8'), true, 'unchanged');
	});
});
