import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, truncateSync, writeSync } from 'node:fs';
import { join } from 'node:path';

export const { people, assets: seeded } = JSON.parse(readFileSync(new URL('seed.json', import.meta.url), 'utf8'));
const folder = process.env.DATA_DIR ?? 'data';
const journal = join(folder, 'journal.jsonl');
const assets = new Map(seeded.map((asset) => [asset.id, { ...asset, version: 1 }]));
const entries = [];

mkdirSync(folder, { recursive: true });
if (existsSync(journal)) {
	const text = readFileSync(journal, 'utf8');
	const whole = text.slice(0, text.lastIndexOf('\n') + 1);
	truncateSync(journal, Buffer.byteLength(whole));
	for (const line of whole.split('\n').filter(Boolean)) apply(JSON.parse(line));
}
const file = openSync(journal, 'a');
process.on('exit', () => closeSync(file));

function apply({ asset, audit }) {
	assets.set(asset.id, asset);
	entries.unshift(...audit);
}

const byName = (one, other) => one.name.localeCompare(other.name, 'en', { sensitivity: 'base' });
const visible = ({ workspace, ...asset }) => asset;

export function findAsset(person, id) {
	const asset = assets.get(id);
	return asset?.workspace === person.workspace ? visible(asset) : null;
}

export function searchAssets(person, text) {
	const wanted = text.toLowerCase();
	return [...assets.values()]
		.filter(({ workspace }) => workspace === person.workspace)
		.filter(({ name, notes }) => `${name}\n${notes}`.toLowerCase().includes(wanted))
		.sort(byName)
		.map(visible);
}

export function readAudit(person) {
	return entries.filter(({ asset }) => assets.get(asset).workspace === person.workspace);
}

export function changeAsset(person, id, version, changes) {
	const asset = assets.get(id);
	if (asset.version !== version) return null;
	const at = new Date().toISOString();
	const audit = Object.keys(changes)
		.filter((field) => changes[field] !== asset[field])
		.map((field) => ({ at, person: person.id, asset: id, field, before: asset[field], after: changes[field] }));
	const change = { asset: { ...asset, ...changes, version: version + 1 }, audit };
	writeSync(file, `${JSON.stringify(change)}\n`);
	fsyncSync(file);
	apply(change);
	return visible(change.asset);
}
