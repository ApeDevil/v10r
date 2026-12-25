/**
 * Site walk check: what a client that follows every link costs the build that was just made, with
 * the pages functions render read for links too, on a local database with a small and a large blog.
 *
 *   NODE_ENV=production bun run build
 *   bun run cost:walk [--json <file>]
 *   bun run cost:walk --plant next-round      # must fail; see planted.ts
 *   bun run cost:walk --explainer-states     # also asks for the addresses plan.ts leaves out; about 6 minutes
 *
 * Nothing leaves this process tree. Needs `bun` on the PATH. Method, result and limits: README.md.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { configurationNamed, PLATFORM_VARIABLES } from '../infrastructure-footprint/configurations.ts';
import { EXPLAINER_STATES, POSTS } from './plan.ts';
import { PLANTED } from './planted.ts';
import type { WalkReport } from './walk.ts';

interface Walk {
	report: WalkReport;
	failures: string[];
	millis: number;
}

const SCHEMA_DUMP = resolve('scripts/cost/infrastructure-footprint/schema-dump.ts');
const WALK_PROCESS = resolve('scripts/cost/site-walk/walk-process.ts');
const OUTPUT = resolve('.vercel/output');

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
		child.once('close', (code) => {
			if (code === 0) return done(Buffer.concat(out).toString('utf-8'));
			fail(new Error(`${args.join(' ')} ended with ${code}\n${Buffer.concat(errors).toString('utf-8').slice(-4000)}`));
		});
	});
}

const regression = argument('plant') ?? '';
if (regression && !(regression in PLANTED))
	throw new Error(`unknown regression ${regression}; one of: ${Object.keys(PLANTED).join(', ')}`);
const explainerStates = process.argv.includes('--explainer-states') ? 'asked' : '';

const workDirectory = mkdtempSync(join(tmpdir(), 'v10r-site-walk-'));
let walks: Walk[];
try {
	await run('bun', [SCHEMA_DUMP, workDirectory], process.env);
	const environment = {
		PATH: process.env.PATH,
		HOME: workDirectory,
		...PLATFORM_VARIABLES,
		...configurationNamed('without-redis').variables,
	};
	const walked = (client: string, sizes: readonly number[]) =>
		run(
			process.execPath,
			[
				'--experimental-strip-types',
				WALK_PROCESS,
				client,
				sizes.join(),
				OUTPUT,
				workDirectory,
				regression,
				explainerStates,
			],
			environment,
		).then((answer) => JSON.parse(answer) as Walk[]);
	walks = (
		await Promise.all([walked('crawler', [POSTS.normal, POSTS.large]), walked('browser', [POSTS.normal])])
	).flat();
} finally {
	rmSync(workDirectory, { recursive: true, force: true });
}

if (regression) console.log(`planted: ${PLANTED[regression as keyof typeof PLANTED].what}`);
console.log(
	'| Client | posts | requests | file addresses | files | redirects | function runs | rendered | links read | depth | s |',
);
for (const { report, millis } of walks)
	console.log(
		`| ${report.client} | ${report.posts} | ${report.requests} | ${report.files} | ${report.distinctFiles} | ${report.redirects} | ` +
			`${report.functionRuns} | ${report.rendered} | ${report.links} | ${report.deepest} | ${Math.round(millis / 1000)} |`,
	);
for (const { report } of walks)
	if (report.unasked > 0)
		console.log(`${report.client}: ${report.unasked} address(es) found and not asked for: ${EXPLAINER_STATES.reason}`);
const file = argument('json');
if (file) writeFileSync(file, JSON.stringify(walks, null, 1));

const failures = walks.flatMap((walk) => walk.failures);
for (const failure of failures) console.error(`FAILED ${failure}`);
if (failures.length === 0) console.log('passed: every walk ended, inside its ceilings');
process.exit(failures.length > 0 ? 1 : 0);
