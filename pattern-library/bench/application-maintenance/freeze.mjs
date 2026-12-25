import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const here = import.meta.dirname;
const FROZEN = ['calibration', 'changes', 'evaluator', 'kit'].flatMap((folder) =>
	readdirSync(join(here, folder)).map((name) => `${folder}/${name}`),
);
const files = [...FROZEN, 'evaluate.mjs', 'outcomes.mjs', 'prepare.mjs', 'protocol.json'];
const digest = (path) =>
	createHash('sha256')
		.update(readFileSync(join(here, path)))
		.digest('hex');
const sha256 = Object.fromEntries(files.sort().map((path) => [path, digest(path)]));
writeFileSync(join(here, 'frozen.json'), `${JSON.stringify({ sha256 }, null, '\t')}\n`);
