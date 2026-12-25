import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const [need, project] = process.argv.slice(2);
const { stdout, stderr } = spawnSync('node', [resolve(import.meta.dirname, 'checks', `${need}.mjs`), project], {
	encoding: 'utf8',
});
if (!stdout) throw new Error(stderr);
const { passed, total, results } = JSON.parse(stdout);
console.log(`${need} ${passed}/${total}`);
for (const { name, reason } of results.filter((result) => !result.passed)) console.log(`  - ${name}: ${reason}`);
