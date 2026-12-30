/** Many residents of the local world act on one feature at the same moment. Usage: tests/crowd/README.md */
import { existsSync, readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { databaseRuns, openWorldDatabase } from '../../scripts/local-world/world-database.ts';
import type { SiteMode } from '../../scripts/local-world/world-environment.ts';
import { BRIDGE_ORIGIN, worldPlaces } from '../../scripts/local-world/world-places.ts';
import { withBrokenRule } from './broken-site.ts';
import { Crowd } from './crowd.ts';
import type { CrowdedFeature, Gathering } from './gathering.ts';
import { seededOrder } from './seeded-order.ts';
import { tribeInCrowd } from './tribe/index.ts';

const FEATURES: readonly CrowdedFeature[] = [tribeInCrowd];
const LONGEST_RUN_MS = 120_000;
const LARGEST_SEED = 1_000_000;

const { values: asked } = parseArgs({
	options: { seed: { type: 'string' }, only: { type: 'string' }, 'broken-rules': { type: 'boolean', default: false } },
});
const seed = asked.seed === undefined ? Math.floor(Math.random() * LARGEST_SEED) : Number(asked.seed);
if (!Number.isInteger(seed) || seed < 0) throw new Error('--seed takes a whole number');

const allGatherings = FEATURES.flatMap(({ gatherings }) => gatherings);
const isAsked = (name: string) => asked.only === undefined || asked.only === name;
const gatherings = allGatherings.filter(({ name }) => isAsked(name));
if (gatherings.length === 0)
	throw new Error(`--only takes one of: ${allGatherings.map(({ name }) => name).join(', ')}`);

const places = worldPlaces();
const ownBridge = await fetch(`${BRIDGE_ORIGIN}/ready`).then(
	async (response) => (await response.text()) === places.postgres,
	() => false,
);
if (!ownBridge || !(await databaseRuns(places)) || !existsSync(places.runningSite))
	throw new Error('First start it: bun run world:start');
const mode = readFileSync(places.runningSite, 'utf8').split(' ')[0] as SiteMode;
const database = openWorldDatabase(places);
const run = crypto.randomUUID().slice(0, 8);

let played = 0;
async function play({ name, play }: Gathering): Promise<Crowd> {
	const crowd = new Crowd({ database, mode }, `${name}-${run}-${++played}`, seededOrder(seed, name));
	try {
		await play(crowd);
	} catch (cause) {
		crowd.failures.push(`stopped early: ${cause instanceof Error ? cause.stack : cause}`);
	}
	return crowd;
}

async function playAll(): Promise<number> {
	let failed = 0;
	for (const gathering of gatherings) {
		const began = performance.now();
		const { failures, requests } = await play(gathering);
		const seconds = ((performance.now() - began) / 1000).toFixed(1);
		console.log(`${failures.length === 0 ? '✓' : '✗'} ${gathering.name} (${requests} requests, ${seconds} s)`);
		for (const failure of failures) console.log(`    ${failure}`);
		if (failures.length === 0) continue;
		failed++;
		console.log(`    Again: bun run test:crowd --seed ${seed} --only ${gathering.name}`);
	}
	return failed;
}

async function breakRules(): Promise<number> {
	if (mode !== 'dev') throw new Error('Rules are broken in the dev server: bun run world:start');
	let unnoticed = 0;
	for (const broken of FEATURES.flatMap(({ brokenRules }) => brokenRules).filter((one) => isAsked(one.gathering))) {
		const gathering = allGatherings.find(({ name }) => name === broken.gathering);
		if (!gathering) throw new Error(`No gathering is called ${broken.gathering}`);
		const { failures } = await withBrokenRule(places, broken, () => play(gathering));
		const noticed = failures.find((failure) => failure.includes(broken.noticedAs));
		console.log(`${noticed ? '✓ noticed' : '✗ NOT NOTICED'}: ${broken.rule}`);
		for (const failure of noticed ? [noticed] : failures) console.log(`    ${failure}`);
		if (!noticed) unnoticed++;
	}
	return unnoticed;
}

console.log(`Seed ${seed}, ${mode === 'build' ? 'production build' : 'dev server'}`);
const began = performance.now();
const failed = await (asked['broken-rules'] ? breakRules() : playAll());
const took = performance.now() - began;
await database.$client.end();
const [good, bad] = asked['broken-rules']
	? ['Every broken rule was noticed', 'broken rules were not noticed']
	: ['Everything held', 'gatherings did not hold'];
console.log(`${failed === 0 ? good : `${failed} ${bad}`} after ${(took / 1000).toFixed(1)} s, seed ${seed}`);
const isTooLong = !asked['broken-rules'] && took > LONGEST_RUN_MS;
if (isTooLong) console.log(`That is longer than the ${LONGEST_RUN_MS / 1000} s a crowd may take.`);
process.exit(failed > 0 || isTooLong ? 1 : 0);
