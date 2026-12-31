/** Prints what the scouts of the current run reported, for the coordinator to check. `--steps ROLE` shows a logbook. */
import { parseArgs } from 'node:util';
import { currentRun, logbooksOf } from './run-folder.ts';

const { values: asked } = parseArgs({ options: { steps: { type: 'string' } } });
const run = currentRun();
const logbooks = logbooksOf(run);

if (asked.steps) {
	const logbook = logbooks.find(({ role }) => role === asked.steps);
	if (!logbook) throw new Error(`${asked.steps} has not begun`);
	for (const [index, { did, at, answer }] of logbook.steps.entries())
		console.log(`${index + 1}. ${did}  [${at}]\n${answer.replaceAll(/^/gm, '     ')}`);
	process.exit(0);
}

console.log(`# ${run.feature} on ${run.ground}`);
for (const { role, steps, clicks, trouble, report, cost } of logbooks) {
	console.log(`\n## ${role}: ${steps.length} steps, ${clicks} clicks${report ? '' : ', no report'}`);
	if (cost) {
		const { fresh, cached, written } = cost.tokens;
		console.log(
			`${cost.model}: ${fresh} tokens read, ${cached} read again from the cache, ${written} written, ${cost.seconds} s`,
		);
	}
	for (const { what, worked, clicks: told, screen } of report?.tried ?? [])
		console.log(`- tried: ${what}: ${worked}, ${told} clicks (${screen})`);
	for (const { where, why, screen } of report?.hesitated ?? [])
		console.log(`- hesitated: ${where}: ${why} (${screen})`);
	for (const { what, screen } of report?.missed ?? []) console.log(`- missed: ${what} (${screen})`);
	for (const what of trouble) console.log(`- unseen trouble at ${what}`);
}
