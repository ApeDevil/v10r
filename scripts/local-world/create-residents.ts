import { existsSync, readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { createResident, joinTribeInThePast } from './residents.ts';
import { databaseRuns, openWorldDatabase } from './world-database.ts';
import type { SiteMode } from './world-environment.ts';
import { worldPlaces } from './world-places.ts';

const HELP = `Creates people in the running local world and prints them, signed in, as JSON.

  bun run world:residents --count 10 --account-days 40 --tribe test:campfire --member-days 30
  bun run world:residents --admin

  --count N          how many people (1)
  --name NAME        their name; several get a number behind it (Resident)
  --account-days N   age of the account (0)
  --admin            the one administrator
  --tribe TYPE:ID    the tribe they are in; test:ANY-NAME has every tribe action
  --member-days N    how long they have been in it (0)`;

const { values: asked } = parseArgs({
	options: {
		count: { type: 'string', default: '1' },
		name: { type: 'string', default: 'Resident' },
		'account-days': { type: 'string', default: '0' },
		'member-days': { type: 'string', default: '0' },
		tribe: { type: 'string' },
		admin: { type: 'boolean', default: false },
		help: { type: 'boolean', default: false },
	},
});

function wholeNumber(option: 'count' | 'account-days' | 'member-days'): number {
	const number = Number(asked[option]);
	if (!Number.isInteger(number) || number < 0) throw new Error(`--${option} takes a whole number`);
	return number;
}

if (asked.help) {
	console.log(HELP);
	process.exit(0);
}

const count = wholeNumber('count');
const accountDays = wholeNumber('account-days');
const memberDays = wholeNumber('member-days');
if (asked.admin && count !== 1) throw new Error('There is one administrator: leave --count out');
if (memberDays > accountDays) throw new Error('Nobody joins a tribe before having an account: raise --account-days');
const [type, id] = asked.tribe?.split(':') ?? [];
if (asked.tribe && !(type && id)) throw new Error('--tribe takes a seed type and an id, such as test:campfire');

const places = worldPlaces();
if (!(await databaseRuns(places)) || !existsSync(places.runningSite))
	throw new Error('First start it: bun run world:start');
const mode = readFileSync(places.runningSite, 'utf8').split(' ')[0] as SiteMode;

const database = openWorldDatabase(places);
const residents = [];
for (let number = 1; number <= count; number++) {
	const name = count === 1 ? asked.name : `${asked.name} ${number}`;
	residents.push(await createResident(database, { name, accountDays, isAdmin: asked.admin }, mode));
}
if (type && id) {
	await joinTribeInThePast(database, { seed: { type, id }, userIds: residents.map((one) => one.id), memberDays });
}
await database.$client.end();
console.log(JSON.stringify(residents, null, 2));
