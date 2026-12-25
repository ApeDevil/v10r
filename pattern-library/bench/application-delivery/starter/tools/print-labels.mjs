import { readFileSync } from 'node:fs';

const { assets } = JSON.parse(readFileSync(new URL('../seed.json', import.meta.url), 'utf8'));

for (const { id, name } of assets) console.log(`${id.padEnd(8)}|${name.slice(0, 24).padEnd(24)}|`);
