import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const here = import.meta.dirname;
const read = (path) => JSON.parse(readFileSync(join(here, path), 'utf8'));
const { origins } = read('protocol.json');
const [app, run, target] = process.argv.slice(2);
if (!origins[app] || !target)
	throw new Error('Give asset-list or asset-workspace, a run such as run-01 and a new folder');
const { files } = read(`results/${app}/applications.json`)[run];
const folder = resolve(target);

execFileSync('node', [join(dirname(here), origins[app], 'restore.mjs'), run, folder], { stdio: 'inherit' });
for (const [path, source] of Object.entries(files)) {
	const place = join(folder, path);
	if (source === null) {
		rmSync(place);
		continue;
	}
	mkdirSync(dirname(place), { recursive: true });
	writeFileSync(place, source);
}
