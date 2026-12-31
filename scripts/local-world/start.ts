/**
 * Starts PostgreSQL, Redis and the site on this machine, or whatever of them no longer runs.
 *
 *   bun run world:start            the dev server
 *   bun run world:start --build    the production build
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { copySources } from './source-copy.ts';
import { startDatabase } from './world-database.ts';
import {
	buildVariables,
	processEnvironment,
	refuseOutsideAddresses,
	type SiteMode,
	siteVariables,
} from './world-environment.ts';
import { BRIDGE_ORIGIN, CHECKOUT, SITE_ORIGIN, SITE_PORT, worldPlaces } from './world-places.ts';
import { endProcess, lastLinesOf, startProcess } from './world-processes.ts';

const SERVICE_DEADLINE_MS = 15_000;
const SITE_DEADLINE_MS = 180_000;

const mode: SiteMode = process.argv.includes('--build') ? 'build' : 'dev';
const places = worldPlaces();
const began = performance.now();
const say = (line: string) => console.log(`[${((performance.now() - began) / 1000).toFixed(1)} s] ${line}`);

async function answers(address: string, expected?: string): Promise<boolean> {
	try {
		const response = await fetch(address, { signal: AbortSignal.timeout(60_000) });
		return response.ok && (!expected || (await response.text()) === expected);
	} catch {
		return false;
	}
}

const recorded = (file: string) => (existsSync(file) ? readFileSync(file, 'utf8') : null);

function buildSite(): void {
	mkdirSync(places.logs, { recursive: true });
	const logFile = join(places.logs, 'build.log');
	const log = openSync(logFile, 'w');
	const { status } = spawnSync('bun', ['run', 'build'], {
		cwd: places.copy,
		env: processEnvironment({ ...buildVariables(CHECKOUT), ...world }, preload),
		stdio: ['ignore', log, log],
	});
	if (status !== 0) throw new Error(`The build failed:\n${lastLinesOf(logFile)}\n(${logFile})`);
}

refuseOutsideAddresses(CHECKOUT);
mkdirSync(places.folder, { recursive: true, mode: 0o755 });

const sources = copySources(CHECKOUT, places);
const inCopy = (file: string) => join(places.copy, file);
const preload = inCopy('scripts/local-world/loopback-only.ts');
const world = { V10R_LOCAL_WORLD_POSTGRES: places.postgres };

const database = await startDatabase(places);
say(database === 'kept' ? 'PostgreSQL runs with the data it had' : 'PostgreSQL runs with an empty database');

const bridgeAnswers = () => answers(`${BRIDGE_ORIGIN}/ready`, places.postgres);
if (!(await bridgeAnswers())) {
	rmSync(places.redisSocket, { force: true });
	await startProcess(
		places,
		'redis',
		{
			program: 'redis-server',
			args: ['--port', '0', '--unixsocket', places.redisSocket, '--save', '', '--appendonly', 'no'],
			env: processEnvironment({}),
			cwd: places.folder,
		},
		async () => existsSync(places.redisSocket),
		SERVICE_DEADLINE_MS,
	);
	await startProcess(
		places,
		'bridge',
		{
			program: 'node',
			args: [inCopy('scripts/local-world/service-bridge.ts'), places.postgres, places.redisSocket],
			env: processEnvironment({}),
			cwd: places.copy,
		},
		bridgeAnswers,
		SERVICE_DEADLINE_MS,
	);
}
say('Redis runs');

const siteAnswers = () => answers(`${SITE_ORIGIN}/api/tribe?type=pattern&id=comments`);
const wantedSite = `${mode} ${sources}`;
if (recorded(places.runningSite) !== wantedSite || !(await siteAnswers())) {
	await endProcess(places, 'site');
	if (mode === 'build' && recorded(places.builtSources) !== sources) {
		say('Building the site, which takes some minutes');
		rmSync(places.builtSources, { force: true });
		buildSite();
		writeFileSync(places.builtSources, sources);
	}
	const args =
		mode === 'build'
			? [inCopy('scripts/perf/serve-build-output.ts'), '--port', String(SITE_PORT), '--compressed']
			: [
					inCopy('node_modules/vite/bin/vite.js'),
					'dev',
					'--host',
					'localhost',
					'--port',
					String(SITE_PORT),
					'--strictPort',
				];
	await startProcess(
		places,
		'site',
		{
			program: 'node',
			args,
			env: processEnvironment({ ...siteVariables(CHECKOUT, mode), ...world }, preload),
			cwd: places.copy,
		},
		siteAnswers,
		SITE_DEADLINE_MS,
	);
	writeFileSync(places.runningSite, wantedSite);
}
say(`The site answers on ${SITE_ORIGIN} (${mode === 'build' ? 'production build' : 'dev server'})`);
console.log(`Logs: ${places.logs}\nPeople: bun run world:residents --help\nRemove everything: bun run world:stop`);
process.exit(0);
