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
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { CAPABILITIES } from './capabilities.ts';
import {
	CONFIGURATIONS,
	type Configuration,
	type ConfigurationName,
	PLATFORM_VARIABLES,
	REQUIRED_VARIABLES,
} from './configurations.ts';
import type { Measurement, PageResult } from './measure.ts';
import { startRedis } from './redis-process.ts';

const MEASURE = resolve('scripts/cost/infrastructure-footprint/measure.ts');
const SCHEMA_DUMP = resolve('scripts/cost/infrastructure-footprint/schema-dump.ts');

interface Ended {
	code: number;
	out: string;
	errors: string;
}

function run(command: string, args: string[], environment: NodeJS.ProcessEnv): Promise<Ended> {
	return new Promise((done, fail) => {
		const child = spawn(command, args, { env: environment, stdio: ['ignore', 'pipe', 'pipe'] });
		const out: Buffer[] = [];
		const errors: Buffer[] = [];
		child.stdout.on('data', (chunk: Buffer) => out.push(chunk));
		child.stderr.on('data', (chunk: Buffer) => errors.push(chunk));
		child.once('error', fail);
		child.once('close', (code) =>
			done({
				code: code ?? 1,
				out: Buffer.concat(out).toString('utf-8'),
				errors: Buffer.concat(errors).toString('utf-8').slice(-4000),
			}),
		);
	});
}

const measureWith = (
	variables: Readonly<Record<string, string>>,
	name: ConfigurationName,
	workDirectory: string,
	...mode: string[]
) =>
	run(process.execPath, ['--experimental-strip-types', MEASURE, name, workDirectory, ...mode], {
		PATH: process.env.PATH,
		HOME: workDirectory,
		...PLATFORM_VARIABLES,
		...variables,
	});

async function measured<Result>(configuration: Configuration, workDirectory: string, ...mode: string[]) {
	const { code, out, errors } = await measureWith(configuration.variables, configuration.name, workDirectory, ...mode);
	if (code !== 0) throw new Error(`${configuration.name} ${mode.join(' ')} ended with code ${code}\n${errors}`);
	return JSON.parse(out) as Result;
}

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
	const dump = await run('bun', [SCHEMA_DUMP, workDirectory], process.env);
	if (dump.code !== 0) throw new Error(`the local database could not be built: ${dump.errors}`);

	const measurements = await Promise.all(
		CONFIGURATIONS.map((configuration) => measured<Measurement>(configuration, workDirectory)),
	);
	const secondInstance = await Promise.all(
		CONFIGURATIONS.filter(({ functions }) => functions).map(async (configuration) => ({
			name: configuration.name,
			services: configuration.services,
			status: await measured<number>(configuration, workDirectory, 'second-instance'),
		})),
	);
	const startsWithout = await Promise.all(
		Object.keys(REQUIRED_VARIABLES).map(async (missing) => {
			const rest = Object.fromEntries(Object.entries(REQUIRED_VARIABLES).filter(([variable]) => variable !== missing));
			return { missing, starts: (await measureWith(rest, 'minimal-dynamic', workDirectory)).code === 0 };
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
