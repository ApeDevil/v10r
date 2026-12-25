import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const here = import.meta.dirname;
const applications = JSON.parse(readFileSync(join(here, 'applications.json'), 'utf8'));
const [run, target] = process.argv.slice(2);
if (!applications[run] || !target) throw new Error('Give a run such as run-01 and an empty folder');
const folder = resolve(target);
if (existsSync(folder)) throw new Error(`${folder} is there already`);

cpSync(join(here, '../application-delivery/starter'), folder, { recursive: true });
const { files, removed = [] } = applications[run];
for (const path of removed) rmSync(join(folder, path), { recursive: true });
for (const [path, source] of Object.entries(files)) {
	mkdirSync(dirname(join(folder, path)), { recursive: true });
	writeFileSync(join(folder, path), source);
}
execFileSync('npm', ['install', '--no-audit', '--no-fund'], { cwd: folder, stdio: 'inherit' });
