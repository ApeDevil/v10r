/** Checks with the scripts, which cost nothing, then prepares a scouting run. Usage: tests/scouts/README.md */
import { spawnSync } from 'node:child_process';
import { featureNamed, openWorld, startRun } from './run-folder.ts';

const feature = featureNamed(process.argv[2] ?? 'tribe');
const world = openWorld();

for (const script of ['test:crowd', 'test:clicks']) {
	const { status } = spawnSync('bun', ['run', script], { stdio: 'inherit' });
	if (status !== 0) throw new Error(`No scouts: ${script} did not pass, and what a script finds needs no AI`);
}

const ground = await feature.freshGround(world);
await world.database.$client.end();
startRun(feature.name, ground);

console.log(`\nThe scouts will go to ${feature.page(ground)}. Send them: bun run scouts:send`);
