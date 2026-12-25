/**
 * What the same crawler walk and the same signed-in journey cost under each delivery architecture,
 * on one build: rendered pages under a bounded address space, files alone, and the declared table.
 *
 *   NODE_ENV=production bun run build
 *   bun run cost:delivery [--output <build output>] [--json <file>]
 *
 * Exits with an error when the declared table answers a request wrongly, renders a minted address,
 * puts a reader's data in a file or a cacheable answer, or publishes a link that nothing answers.
 * Needs `bun` on the PATH. Method, result and limits: README.md.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { publishedAddresses } from '../access-cost.ts';
import { buildOutputSite } from '../crawl-regression.ts';
import { CONFIGURATIONS, PLATFORM_VARIABLES } from '../infrastructure-footprint/configurations.ts';
import { ARCHITECTURES, type ArchitectureName } from './architectures.ts';
import type { DeliveryMeasurement, Tally } from './measure.ts';
import { runsByRoute, walk } from './workloads.ts';

const AT_ONCE = 3;
const MEASURE = resolve('scripts/cost/delivery-architectures/measure.ts');
const SCHEMA_DUMP = resolve('scripts/cost/infrastructure-footprint/schema-dump.ts');
const LANGUAGES = ['/', '/de', '/ru'];

const argument = (name: string) => {
	const at = process.argv.indexOf(`--${name}`);
	return at === -1 ? undefined : process.argv[at + 1];
};

function run(command: string, args: string[], environment: NodeJS.ProcessEnv): Promise<string> {
	return new Promise((done, fail) => {
		const child = spawn(command, args, { env: environment, stdio: ['ignore', 'pipe', 'pipe'] });
		const out: Buffer[] = [];
		const errors: Buffer[] = [];
		child.stdout.on('data', (chunk: Buffer) => out.push(chunk));
		child.stderr.on('data', (chunk: Buffer) => errors.push(chunk));
		child.once('error', fail);
		child.once('close', (code) =>
			code === 0
				? done(Buffer.concat(out).toString('utf-8'))
				: fail(
						new Error(`${args.join(' ')} ended with ${code}\n${Buffer.concat(errors).toString('utf-8').slice(-4000)}`),
					),
		);
	});
}

const output = resolve(argument('output') ?? '.vercel/output');
const workDirectory = mkdtempSync(join(tmpdir(), 'v10r-delivery-'));
const measurements: DeliveryMeasurement[] = [];
let declaredRuns: [string, number][] = [];
try {
	const site = buildOutputSite(output);
	const sitemap = readFileSync(join(output, 'static/sitemap-pages.xml'), 'utf-8');
	const [links] = await Promise.all([
		publishedAddresses(site, [sitemap], LANGUAGES).then((starts) => walk(site, starts)),
		run('bun', [SCHEMA_DUMP, workDirectory], process.env),
	]);
	declaredRuns = await runsByRoute(site, links);
	writeFileSync(join(workDirectory, 'links.json'), JSON.stringify(links));

	const variables = CONFIGURATIONS.find(({ name }) => name === 'without-redis')?.variables;
	const environment = { PATH: process.env.PATH, HOME: workDirectory, ...PLATFORM_VARIABLES, ...variables };
	const waiting = [...ARCHITECTURES];
	const worker = async () => {
		for (let next = waiting.shift(); next; next = waiting.shift())
			measurements.push(
				JSON.parse(
					await run(
						process.execPath,
						['--experimental-strip-types', MEASURE, next.name, output, workDirectory],
						environment,
					),
				) as DeliveryMeasurement,
			);
	};
	await Promise.all(Array.from({ length: AT_ONCE }, worker));
} finally {
	rmSync(workDirectory, { recursive: true, force: true });
}

const of = (name: ArchitectureName) =>
	measurements.find(({ architecture }) => architecture === name) as DeliveryMeasurement;
const declared = of('declared');
const masked = (words: string) => words.replace(/\d+(?:\.\d+)?/g, '0');
const megabytes = (bytes: number) => (bytes / 1e6).toFixed(1);
const tallied = ({ requests, files, runs, fileBytes, functionBytes, statements, cpuMs }: Tally) =>
	`${requests} | ${files} | ${runs} | ${megabytes(fileBytes)} | ${megabytes(functionBytes)} | ${statements} | ${cpuMs}`;

console.log(
	'| Architecture | requests | files | redirects | runs | MB of files | KB a run | mean CPU ms a run | CPU s in all | statuses (runs made) |',
);
for (const { name } of ARCHITECTURES) {
	const { crawl } = of(name);
	console.log(
		`| ${name} | ${crawl.requests} | ${crawl.files} | ${crawl.redirects} | ${crawl.runs} | ${megabytes(crawl.fileBytes)} | ` +
			`${Math.round(crawl.bytesPerRun / 1000)} | ${crawl.meanCpuMs} | ${Math.round((crawl.meanCpuMs * crawl.runs) / 1000)} | ${JSON.stringify(crawl.statuses)} (${crawl.sampled}) |`,
	);
}
console.log('\n| Signed in | requests | files | runs | MB of files | MB of functions | statements | CPU ms |');
for (const { name } of ARCHITECTURES) {
	console.log(`| ${name}, documents | ${tallied(of(name).documents)} |`);
	console.log(`| ${name}, navigations | ${tallied(of(name).navigations)} |`);
}
console.log('');
for (const { name } of ARCHITECTURES) {
	const { minted, wrong, leaks, words, deadLinks } = of(name);
	const otherWords = Object.keys(words).filter((page) => masked(words[page]) !== masked(declared.words[page]));
	console.log(
		`${name}: ${minted.runs} runs for ${minted.requests} requests on minted addresses, ${minted.rendered} rendered; ` +
			`wrong: ${wrong.join(', ') || 'none'}; leaks: ${leaks.length}; other words than declared: ${otherWords.join(' ') || 'none'}; ` +
			`links answered "not found": ${deadLinks.length}`,
	);
}
console.log('\n| Runs of the declared walk | route |');
for (const [route, runs] of declaredRuns) console.log(`| ${runs} | ${route} |`);
const file = argument('json');
if (file) writeFileSync(file, JSON.stringify(measurements, null, 1));

const failures = [
	...declared.wrong.map((request) => `the declared table answers wrongly: ${request}`),
	...declared.leaks,
	...declared.deadLinks.map(
		({ address, from }) => `${from ?? 'the sitemap'} links to ${address}, which nothing answers`,
	),
];
for (const failure of failures) console.error(`FAILED ${failure}`);
process.exit(failures.length > 0 ? 1 : 0);
