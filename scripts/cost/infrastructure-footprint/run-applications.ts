/**
 * The least infrastructure three kinds of application need, checked on the build that was just made:
 * a static reference, an authenticated editor, and compute-heavy work in the browser or on the server.
 *
 *   NODE_ENV=production bun run build
 *   bun run cost:footprint:applications [--json <file>]
 *
 * Exits with an error when an application is not served from exactly the configuration that
 * `applications.ts` declares upwards, when one of its services turns out not to be needed, when an
 * outage costs more or less than declared, when work does not resume after one, or when browser and
 * server build different files. Needs `bun`, `redis-server` and Chromium. Method and result: APPLICATIONS.md.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { APPLICATION_TYPES } from './applications.ts';
import { computeInBrowser } from './browser-compute.ts';
import { buildDatabase, measured, measureWith } from './configuration-process.ts';
import { CONFIGURATIONS, configurationNamed, PARTIAL_CONFIGURATIONS } from './configurations.ts';
import type { ApplicationMeasurement } from './measure-application.ts';
import { startRedis } from './redis-process.ts';

const MEASURE = 'measure-application.ts';
const PROCESSES_AT_ONCE = 4;
const VARIABLES_OF = 'authenticated editor';
const workDirectory = mkdtempSync(join(tmpdir(), 'v10r-applications-'));
const redis = await startRedis(workDirectory);
const failures: string[] = [];
const servesAll = ({ essentials }: ApplicationMeasurement) => essentials.every(({ outcome }) => outcome === 'served');

async function inTurn(jobs: readonly (() => Promise<void>)[]): Promise<void> {
	const left = [...jobs];
	const work = async () => {
		for (let next = left.shift(); next; next = left.shift()) await next();
	};
	await Promise.all(Array.from({ length: PROCESSES_AT_ONCE }, work));
}

/** Whether the application still works in its smallest configuration with one variable unset. */
async function worksWithout(missing: string): Promise<boolean> {
	const { name, variables } = configurationNamed('without-redis');
	const rest = Object.fromEntries(Object.entries(variables).filter(([variable]) => variable !== missing));
	const { code, out } = await measureWith(MEASURE, rest, name, workDirectory, VARIABLES_OF, 'essentials-only');
	return code === 0 && servesAll(JSON.parse(out) as ApplicationMeasurement);
}

try {
	await buildDatabase(workDirectory);
	const configurations = [...CONFIGURATIONS, ...PARTIAL_CONFIGURATIONS];
	const browser = await computeInBrowser();
	const variables = Object.keys(configurationNamed('without-redis').variables);
	const works: Record<string, boolean> = {};
	const measurements: ApplicationMeasurement[] = [];
	await inTurn([
		...[...configurations].reverse().flatMap((configuration) =>
			APPLICATION_TYPES.map(({ name }) => async () => {
				measurements.push(await measured<ApplicationMeasurement>(MEASURE, configuration, workDirectory, name));
			}),
		),
		...variables.map((variable) => async () => {
			works[variable] = await worksWithout(variable);
		}),
	]);

	for (const { name, smallest, services, outages } of APPLICATION_TYPES) {
		const of = (configuration: string) => {
			const found = measurements.find((one) => one.application === name && one.configuration === configuration);
			if (!found) throw new Error(`${name} was not measured in ${configuration}`);
			return found;
		};
		console.log(`\n## ${name}`);
		console.log(`| Essential | ${configurations.map((configuration) => configuration.name).join(' | ')} |`);
		for (const [index, { name: essential }] of of(smallest).essentials.entries()) {
			const cells = configurations.map((configuration) => {
				const { outcome, loss, functionRuns, calls, overSockets } = of(configuration.name).essentials[index];
				const work = Object.entries({
					function: functionRuns,
					...calls,
					transaction: overSockets.transactions,
					'statement inside': overSockets.statements,
				})
					.filter(([, count]) => count)
					.map(([kind, count]) => `${count} ${kind}`);
				return `${outcome}${loss ? ` (${loss})` : ''} ${work.join(', ')}`;
			});
			console.log(`| ${essential} | ${cells.join(' | ')} |`);
		}

		const from = CONFIGURATIONS.findIndex((configuration) => configuration.name === smallest);
		for (const [position, configuration] of CONFIGURATIONS.entries())
			if (servesAll(of(configuration.name)) !== position >= from)
				failures.push(`${name}: ${configuration.name} ${position >= from ? 'does not serve' : 'already serves'} it`);
		for (const { name: partial, services: present } of PARTIAL_CONFIGURATIONS) {
			const [left] = services.filter((service) => !present.includes(service));
			if (left && servesAll(of(partial))) failures.push(`${name}: works without ${left}, which is declared needed`);
		}
		for (const { configuration, outages: measuredOutages, repeated } of configurations.map((one) => of(one.name))) {
			for (const { lost, during, after } of measuredOutages) {
				console.log(
					`${configuration}, ${lost} does not answer: ${JSON.stringify(during)}; back: ${JSON.stringify(after)}`,
				);
				const declared = outages.find((outage) => outage.lost === lost);
				for (const [probe, outcome] of Object.entries(during))
					if ((outcome === 'served') !== declared?.keeps.includes(probe))
						failures.push(`${name}: without an answer from ${lost}, "${probe}" is ${outcome}, not as declared`);
				for (const [probe, outcome] of Object.entries(after))
					if (outcome !== 'served') failures.push(`${name}: after ${lost} is back, "${probe}" is ${outcome}`);
			}
			if (repeated) console.log(`${configuration}, repeated work: ${JSON.stringify(repeated)}`);
		}
		for (const { lost } of outages)
			if (!measurements.some((one) => one.application === name && one.outages.some((outage) => outage.lost === lost)))
				failures.push(`${name}: the outage of ${lost} was never measured`);
	}

	console.log(`\n## compute-heavy, in the browser (static-only)\n${JSON.stringify(browser, null, 1)}`);
	for (const [check, happened] of Object.entries(browser.checks)) if (!happened) failures.push(`browser: ${check}`);
	if (browser.functionRuns > 0) failures.push(`browser: ${browser.functionRuns} function(s) ran`);
	for (const { configuration, builtFile } of measurements) {
		if (!builtFile) continue;
		console.log(`${configuration}: the server built ${builtFile}`);
		if (builtFile !== browser.builtFile) failures.push(`${configuration} and the browser built different files`);
	}

	const unneeded = variables.filter((variable) => works[variable]);
	console.log(`\n${VARIABLES_OF} works without: ${unneeded.join(', ') || 'none of its variables left out'}`);

	const target = process.argv.indexOf('--json');
	if (target !== -1)
		writeFileSync(process.argv[target + 1], JSON.stringify({ measurements, browser, unneeded }, null, 1));
} finally {
	redis.process.kill();
	await new Promise((done) => redis.process.once('close', done));
	rmSync(workDirectory, { recursive: true, force: true });
}
for (const failure of failures) console.error(`FAILED ${failure}`);
process.exit(failures.length > 0 ? 1 : 0);
