import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const here = import.meta.dirname;
const FROZEN = [
	'requirements',
	'starter',
	'kit',
	'evaluator',
	'protocol.json',
	'evaluate.mjs',
	'transcript.mjs',
	'statistics.mjs',
	'score.mjs',
	'prepare.mjs',
];
const files = FROZEN.flatMap((path) =>
	statSync(join(here, path)).isDirectory()
		? readdirSync(join(here, path), { recursive: true }).map((name) => `${path}/${name}`)
		: [path],
).filter((path) => statSync(join(here, path)).isFile());
const digest = (path) =>
	createHash('sha256')
		.update(readFileSync(join(here, path)))
		.digest('hex');
const sha256 = Object.fromEntries(files.sort().map((path) => [path, digest(path)]));
writeFileSync(join(here, 'frozen.json'), `${JSON.stringify({ sha256 }, null, '\t')}\n`);
