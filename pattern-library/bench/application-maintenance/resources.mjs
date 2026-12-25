import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import './evaluator/corrected.mjs';

const { startApplication, pause } = await import('../application-delivery/evaluator/harness.mjs');
const { signIn } = await import('../application-delivery/evaluator/asset-workspace.mjs');
const { chromium } = createRequire(import.meta.url)('playwright');
const VISITS = 5;
const REQUESTS = 300;
const TICK_MS = 10;

const [target, app] = process.argv.slice(2);
if (!existsSync(target ?? '') || !['asset-list', 'asset-workspace'].includes(app))
	throw new Error('Give the folder of an application and asset-list or asset-workspace');
const folder = resolve(target);

const quantile = (values, share) =>
	[...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * share))];
const median = (values) => quantile(values, 0.5);
const rounded = (value) => Math.round(value * 10) / 10;

function bytesIn(path, leftOut = []) {
	if (!existsSync(path)) return 0;
	return readdirSync(path, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile() && !leftOut.some((part) => entry.parentPath.includes(part)))
		.reduce((sum, entry) => sum + statSync(join(entry.parentPath, entry.name)).size, 0);
}

function npm(...args) {
	const env = { ...process.env, NEXT_TELEMETRY_DISABLED: '1' };
	return spawnSync('npm', args, { cwd: folder, encoding: 'utf8', env, maxBuffer: 1 << 28 });
}

function measureBuild() {
	const {
		scripts,
		dependencies = {},
		devDependencies = {},
	} = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
	const packages = npm('ls', '--all', '--parseable').stdout.trim().split('\n').length - 1;
	const installed = {
		direct: Object.keys(dependencies).length + Object.keys(devDependencies).length,
		packages,
		installedBytes: bytesIn(join(folder, 'node_modules')),
	};
	if (!scripts.build) return installed;
	rmSync(join(folder, '.next'), { recursive: true, force: true });
	const started = performance.now();
	const { status } = npm('run', 'build');
	if (status !== 0) throw new Error('It does not build');
	return {
		...installed,
		buildSeconds: rounded((performance.now() - started) / 1000),
		buildBytes: bytesIn(join(folder, '.next'), ['.next/cache']),
		clientScriptBytes: bytesIn(join(folder, '.next/static')),
	};
}

function processesOf(dataDir) {
	return readdirSync('/proc')
		.filter((name) => /^\d+$/.test(name))
		.filter((pid) => {
			try {
				return readFileSync(`/proc/${pid}/environ`, 'utf8').includes(`DATA_DIR=${dataDir}`);
			} catch {
				return false;
			}
		});
}

function memoryOf(dataDir) {
	const kilobytes = processesOf(dataDir).map((pid) =>
		Number(/^Pss:\s+(\d+)/m.exec(readFileSync(`/proc/${pid}/smaps_rollup`, 'utf8'))[1]),
	);
	return rounded(kilobytes.reduce((sum, value) => sum + value, 0) / 1024);
}

function processorMs(dataDir) {
	const ticks = processesOf(dataDir).map((pid) => {
		const fields = readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1].split(' ');
		return Number(fields[11]) + Number(fields[12]);
	});
	return ticks.reduce((sum, value) => sum + value, 0) * TICK_MS;
}

async function visit(context, address, ready) {
	const page = await context.newPage();
	const session = await context.newCDPSession(page);
	await session.send('Network.enable');
	const types = new Map();
	const seen = { bytes: 0, scriptBytes: 0, requests: 0 };
	session.on('Network.responseReceived', ({ requestId, type }) => types.set(requestId, type));
	session.on('Network.loadingFinished', ({ requestId, encodedDataLength }) => {
		seen.bytes += encodedDataLength;
		seen.requests += 1;
		if (types.get(requestId) === 'Script') seen.scriptBytes += encodedDataLength;
	});
	const started = performance.now();
	await page.goto(address);
	await ready(page);
	const usableMs = performance.now() - started;
	await page.waitForLoadState('networkidle');
	return { page, usableMs, ...seen };
}

async function repeat(times, work) {
	const taken = [];
	for (let turn = 1; turn <= times; turn++) {
		const started = performance.now();
		await work(turn);
		taken.push(performance.now() - started);
	}
	return { median: rounded(median(taken)), p95: rounded(quantile(taken, 0.95)) };
}

async function costOf(dataDir, name, work) {
	const before = processorMs(dataDir);
	const taken = await repeat(REQUESTS, work);
	const used = processorMs(dataDir) - before;
	return { [`${name}Ms`]: taken.median, [`${name}P95Ms`]: taken.p95, [`${name}ProcessorMs`]: rounded(used / REQUESTS) };
}

const added = async (page, name) => {
	const form = page.getByRole('form', { name: 'Add asset' });
	await form.getByLabel('Name', { exact: true }).fill(name);
	await form.getByLabel('Quantity', { exact: true }).fill('1');
	await form.getByRole('button', { name: 'Add asset' }).click();
	await page.getByRole('list', { name: 'Asset list' }).getByText(name, { exact: false }).first().waitFor();
};

const readiness = {
	'asset-list': (page) => page.getByRole('form', { name: 'Add asset' }).waitFor(),
	'asset-workspace': (page) => page.getByRole('list', { name: 'Asset list' }).getByRole('link').first().waitFor(),
};

async function measureVisits(browser, address, cookie) {
	const visits = [];
	let again;
	let interaction;
	for (let turn = 0; turn < VISITS; turn++) {
		const context = await browser.newContext();
		if (cookie) {
			const at = cookie.indexOf('=');
			await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: address }]);
		}
		const first = await visit(context, address, readiness[app]);
		visits.push(first);
		again = await visit(context, address, readiness[app]);
		if (app === 'asset-list' && turn === 0) {
			await pause(500);
			interaction = await repeat(20, (count) => added(again.page, `Asset ${String(count).padStart(2, '0')}`));
		}
		await context.close();
	}
	return {
		firstVisitBytes: visits[0].bytes,
		firstVisitScriptBytes: visits[0].scriptBytes,
		firstVisitRequests: visits[0].requests,
		laterVisitBytes: again.bytes,
		usableMs: rounded(median(visits.map(({ usableMs }) => usableMs))),
		...(interaction ? { addMs: interaction.median } : {}),
	};
}

const get = async (address, path, cookie) => {
	const response = await fetch(address + path, { headers: cookie ? { cookie } : {} });
	await response.arrayBuffer();
	if (response.status !== 200) throw new Error(`${path} answers ${response.status}`);
};

const build = measureBuild();
const startMs = [];
for (let turn = 0; turn < 3; turn++) {
	const started = performance.now();
	const application = await startApplication(folder);
	startMs.push(performance.now() - started);
	await application.stop();
}
const dataDir = mkdtempSync(join(tmpdir(), 'measured-'));
const application = await startApplication(folder, { dataDir });
const { address } = application;
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
try {
	const person = app === 'asset-workspace' ? await signIn(address, 'ada') : null;
	await pause(1_000);
	const idleMemoryMb = memoryOf(dataDir);
	const visits = await measureVisits(browser, address, person?.cookie);
	const page = await costOf(dataDir, 'page', () => get(address, '/', person?.cookie));
	const work = {};
	if (person) {
		Object.assign(work, await costOf(dataDir, 'read', () => person.asset('n1')));
		Object.assign(
			work,
			await costOf(dataDir, 'change', async (version) => {
				const { status } = await person.change('n1', version, { notes: `Note ${version}` });
				if (status !== 200) throw new Error(`Change ${version} answers ${status}`);
			}),
		);
		work.storedBytes = bytesIn(dataDir);
	}
	const loadedMemoryMb = memoryOf(dataDir);
	const startMedian = rounded(median(startMs));
	console.log(
		JSON.stringify({ ...build, startMs: startMedian, idleMemoryMb, loadedMemoryMb, ...visits, ...page, ...work }),
	);
} finally {
	await browser.close();
	await application.stop();
	rmSync(dataDir, { recursive: true, force: true });
}
