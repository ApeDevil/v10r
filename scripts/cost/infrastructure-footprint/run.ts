/**
 * What the build that was just made can do with files only, with functions and no service, and with
 * the services, all on this machine.
 *
 *   NODE_ENV=production bun run build
 *   bun run cost:footprint [--json <file>]
 *
 * Exits with an error when a capability is not served from exactly the configuration that
 * `capabilities.ts` declares upwards, when a limit is shared without Redis or not shared with it,
 * when a required variable is not required, or when a page fails with every service present. Needs `bun` and `redis-server` on the PATH. Method and result: README.md.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CAPABILITIES } from './capabilities.ts';
import { buildDatabase, measured, measureWith } from './configuration-process.ts';
import { CONFIGURATIONS, REQUIRED_VARIABLES } from './configurations.ts';
import type { Measurement, PageResult } from './measure.ts';
import { startRedis } from './redis-process.ts';

const MEASURE = 'measure.ts';
const UUID = /[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}/g;
const withoutMeasurements = (words: string) => words.replace(UUID, 'id').replace(/\d+(?:\.\d+)?/g, '0');

function comparePages(pages: Measurement['pages'], full: Measurement['pages']) {
	const found = { same: 0, less: [] as string[], failed: [] as string[] };
	for (const [address, page] of Object.entries(pages) as [string, PageResult][]) {
		if (page.status >= 400) found.failed.push(address);
		else if (withoutMeasurements(page.words) === withoutMeasurements(full[address].words)) found.same++;
		else found.less.push(address);
	}
	return found;
}

const workDirectory = mkdtempSync(join(tmpdir(), 'v10r-footprint-'));
const redis = await startRedis(workDirectory);
const failures: string[] = [];
try {
	await buildDatabase(workDirectory);

	const measurements = await Promise.all(
		CONFIGURATIONS.map((configuration) => measured<Measurement>(MEASURE, configuration, workDirectory)),
	);
	const secondInstance = await Promise.all(
		CONFIGURATIONS.filter(({ functions }) => functions).map(async (configuration) => ({
			name: configuration.name,
			services: configuration.services,
			status: await measured<number>(MEASURE, configuration, workDirectory, 'second-instance'),
		})),
	);
	const startsWithout = await Promise.all(
		Object.keys(REQUIRED_VARIABLES).map(async (missing) => {
			const rest = Object.fromEntries(Object.entries(REQUIRED_VARIABLES).filter(([variable]) => variable !== missing));
			return { missing, starts: (await measureWith(MEASURE, rest, 'minimal-dynamic', workDirectory)).code === 0 };
		}),
	);

	const full = measurements[measurements.length - 1];
	const names = CONFIGURATIONS.map(({ name }) => name);
	console.log(`| Capability | ${names.join(' | ')} |`);
	for (const [index, { name, smallest }] of CAPABILITIES.entries()) {
		const results = measurements.map(({ capabilities }) => capabilities[index]);
		const cells = results.map(({ outcome, loss, functionRuns, calls }) => {
			const work = Object.entries({ function: functionRuns, ...calls }).filter(([, count]) => count);
			return `${outcome}${loss ? ` (${loss})` : ''} ${work.map(([kind, count]) => `${count} ${kind}`).join(', ')}`;
		});
		console.log(`| ${name} | ${cells.join(' | ')} |`);
		const firstServed = names[results.findIndex(({ outcome }) => outcome === 'served')];
		if (firstServed !== smallest) failures.push(`${name}: first served by ${firstServed}, declared ${smallest}`);
		for (const [position, { outcome }] of results.entries())
			if (position > names.indexOf(smallest) && outcome !== 'served')
				failures.push(`${name}: ${outcome} by ${names[position]}, though ${smallest} is declared to serve it`);
	}
	for (const { configuration, addresses, files, redirects, functions, pages, unanswered } of measurements) {
		const { same, less, failed } = comparePages(pages, full.pages);
		const work: Record<string, number> = {};
		for (const { calls } of Object.values(pages))
			for (const [service, count] of Object.entries(calls)) work[service] = (work[service] ?? 0) + count;
		console.log(
			`${configuration}: ${addresses} published addresses, ${files} files, ${redirects} redirects, ${functions} functions; ` +
				`of ${Object.keys(pages).length} English function pages ${same} as with every service, ${less.length} with less, ${failed.length} failed; ` +
				`service calls ${JSON.stringify(work)}; calls to nothing ${JSON.stringify(unanswered)}`,
		);
		if (less.length > 0) console.log(`  with less: ${less.join(' ')}`);
		if (failed.length > 0 && configuration !== 'static-only') console.log(`  failed: ${failed.join(' ')}`);
		if (configuration === 'full-service')
			failures.push(...failed.map((address) => `${address} fails with every service`));
	}
	for (const { name, services, status } of secondInstance) {
		console.log(`${name}: a limit spent on one instance answers ${status} on another`);
		const spent = measurements.find(({ configuration }) => configuration === name)?.spentLimitStatus;
		if (spent !== 429) failures.push(`${name}: the limit was not spent on the first instance, it answers ${spent}`);
		const expected = services.includes('redis') ? 429 : 200;
		if (status !== expected) failures.push(`${name}: another instance answers ${status}, expected ${expected}`);
	}
	for (const { missing, starts } of startsWithout) {
		console.log(`minimal-dynamic without ${missing}: ${starts ? 'starts' : 'does not start'}`);
		if (starts) failures.push(`${missing} is declared required, but the functions start without it`);
	}
	const target = process.argv.indexOf('--json');
	if (target !== -1)
		writeFileSync(process.argv[target + 1], JSON.stringify({ measurements, secondInstance, startsWithout }, null, 1));
} finally {
	redis.process.kill();
	await new Promise((done) => redis.process.once('close', done));
	rmSync(workDirectory, { recursive: true, force: true });
}
for (const failure of failures) console.error(`FAILED ${failure}`);
process.exit(failures.length > 0 ? 1 : 0);
