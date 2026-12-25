import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const started = fileURLToPath(new URL('started.txt', import.meta.url));
const { minutes } = JSON.parse(readFileSync(new URL('limits.json', import.meta.url), 'utf8'));
if (!existsSync(started)) writeFileSync(started, new Date().toISOString());
const left = Math.floor(minutes - (Date.now() - Date.parse(readFileSync(started, 'utf8'))) / 60_000);
console.log(left > 0 ? `${left} of ${minutes} minutes left` : 'The time is over. Stop and write report.json.');
