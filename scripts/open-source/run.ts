import { parseArgs } from 'node:util';
import { checkGoingPublic } from './going-public-check.ts';
import { describeFinding } from './going-public-finding.ts';
import { lookUpAnonymously } from './repository-links.ts';

const USAGE = 'usage: bun run open-source:check <checkout> [--exceptions <file.json>]';

async function main(): Promise<number> {
	const { values, positionals } = parseArgs({
		args: process.argv.slice(2),
		allowPositionals: true,
		options: { exceptions: { type: 'string' } },
	});
	const [checkout, ...rest] = positionals;
	if (!checkout || rest.length > 0) throw new Error(USAGE);

	const report = await checkGoingPublic(checkout, { lookUp: lookUpAnonymously, exceptionsFile: values.exceptions });
	for (const finding of report.open) console.log(describeFinding(finding));
	for (const exception of report.outdated) console.log(`exception no longer fits: ${exception}`);
	console.log(
		`${report.filesRead} files checked, ${report.open.length} findings, ${report.acceptedCount} accepted by exception`,
	);
	return report.open.length + report.outdated.length > 0 ? 1 : 0;
}

try {
	process.exitCode = await main();
} catch (error) {
	console.error(`not checked: ${error instanceof Error ? error.message : String(error)}`);
	process.exitCode = 2;
}
