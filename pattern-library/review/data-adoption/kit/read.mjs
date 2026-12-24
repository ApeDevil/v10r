import { spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';

const { LIBRARY_REPOSITORY, LIBRARY_REVISION, CONSULT_LOG } = process.env;
const path = (process.argv[2] ?? '').replace(/#.*$/, '').replace(/\/$/, '');
const { status, stdout } = spawnSync('git', ['-C', LIBRARY_REPOSITORY, 'show', `${LIBRARY_REVISION}:${path}`], {
	encoding: 'utf8',
	maxBuffer: 64 * 1024 * 1024,
});
const folder = stdout.startsWith('tree ');
appendFileSync(
	CONSULT_LOG,
	`${JSON.stringify({ by: 'read', path, folder, found: status === 0, bytes: stdout.length })}\n`,
);
if (status !== 0) {
	console.error(`Not in the library: ${path}`);
	process.exit(1);
}
console.log(stdout);
