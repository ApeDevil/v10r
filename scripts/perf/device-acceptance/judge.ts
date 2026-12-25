import { readFileSync } from 'node:fs';
import { judge } from './device-record.ts';

for (const file of process.argv.slice(2))
	console.log(file, JSON.stringify(judge(JSON.parse(readFileSync(file, 'utf8'))), null, 2));
