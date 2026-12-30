import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as v from 'valibot';
import { TrendEditionSchema } from '../../src/lib/trends/trend-assessment.ts';
import { importTrendEdition } from '../../src/lib/trends/trend-history.ts';

const EDITIONS = resolve(import.meta.dirname, '../../src/lib/trends/editions');
const readJson = (path: string): unknown => JSON.parse(readFileSync(path, 'utf-8'));

const [draft] = process.argv.slice(2);
if (!draft) {
	console.error('usage: bun run scripts/trends/import-edition.ts <draft.json>');
	process.exit(2);
}

const published = readdirSync(EDITIONS)
	.filter((name) => name.endsWith('.json'))
	.map((name) => v.parse(TrendEditionSchema, readJson(resolve(EDITIONS, name))));
const outcome = importTrendEdition(published, readJson(draft), new Date().toISOString().slice(0, 10));

if (outcome.result === 'refused') {
	console.error(`refused, nothing written:\n${outcome.problems.map((problem) => `- ${problem}`).join('\n')}`);
	process.exitCode = 1;
} else if (outcome.result === 'already-published') {
	console.log('already published, nothing written');
} else {
	const path = resolve(EDITIONS, `${outcome.edition.date}.json`);
	writeFileSync(path, `${JSON.stringify(outcome.edition, null, '\t')}\n`, { flag: 'wx' });
	const { exitCode } = Bun.spawnSync(['bunx', 'biome', 'format', '--write', path], { stderr: 'inherit' });
	console.log(`published ${path}`);
	process.exitCode = exitCode;
}
