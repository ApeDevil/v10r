import { execFile, execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';

const here = import.meta.dirname;
const bench = dirname(here);
const trial = join(bench, 'application-delivery');
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const { minutes, origins } = read(join(here, 'protocol.json'));
const { arms, message } = read(join(trial, 'protocol.json'));
const FIRST_PORT = { 'asset-list': 23_000, 'asset-workspace': 24_000 };
const target = process.argv[2];
if (!target || existsSync(target)) throw new Error('Give a new folder outside the repository');
const folder = resolve(target);
const run = promisify(execFile);
const filled = (text, values) => text.replace(/\{\{(\w+)\}\}/g, (_, name) => values[name]);

const material = join(folder, 'operator/material');
mkdirSync(dirname(material), { recursive: true });
execFileSync('node', [join(trial, 'prepare.mjs'), material, 'asset-list', '1'], { stdio: 'inherit' });
const library = join(material, 'operator/library');

async function prepareRun(app, { run: name, arm, block }, index) {
	const place = join(folder, app, name);
	const original = join(folder, app, 'operator/originals', name);
	await run('node', [join(bench, origins[app], 'restore.mjs'), name, original], { maxBuffer: 1 << 26 });
	cpSync(original, join(place, 'app'), { recursive: true, verbatimSymlinks: true });
	const env = { ...process.env, NEXT_TELEMETRY_DISABLED: '1' };
	await run('npm', ['run', 'build'], { cwd: original, env, maxBuffer: 1 << 26 });
	cpSync(join(trial, `requirements/${app}.md`), join(place, 'REQUIREMENTS.md'));
	cpSync(join(here, `changes/${app}.md`), join(place, 'CHANGE.md'));
	for (const file of ['browser.mjs', 'clock.mjs', ...(arm === 'mcp' ? ['ask.mjs'] : [])])
		cpSync(join(trial, 'kit', file), join(place, 'kit', file));
	const limits = { minutes: minutes[app], browser: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE };
	writeFileSync(join(place, 'kit/limits.json'), JSON.stringify(limits));
	if (arm !== 'docs') {
		cpSync(library, join(place, 'library'), { recursive: true });
		rmSync(join(place, 'library', arm === 'cards' ? 'server.mjs' : 'docs/pattern-library'), { recursive: true });
	}
	const port = FIRST_PORT[app] + index * 10;
	const brief = readFileSync(join(here, 'kit/brief.md'), 'utf8');
	const values = { folder: place, minutes: minutes[app], reading: arms[arm], port, lastPort: port + 9 };
	writeFileSync(join(place, 'BRIEF.md'), filled(brief, values));
	return { run: name, app, block, arm, message: filled(message, { folder: place }) };
}

for (const app of Object.keys(origins)) {
	const { runs } = read(join(bench, origins[app], 'operator/runs.json'));
	const prepared = [];
	const waiting = runs.entries();
	const line = async () => {
		for (const [index, entry] of waiting) prepared[index] = await prepareRun(app, entry, index);
	};
	await Promise.all([line(), line(), line()]);
	writeFileSync(join(folder, app, 'operator/index.json'), `${JSON.stringify({ app, runs: prepared }, null, '\t')}\n`);
	console.table(prepared.map(({ run: name, block, arm }) => ({ app, name, block, arm })));
}
