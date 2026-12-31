import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openWorldDatabase } from '../../scripts/local-world/world-database.ts';
import type { SiteMode } from '../../scripts/local-world/world-environment.ts';
import { worldPlaces } from '../../scripts/local-world/world-places.ts';
import { FEATURES } from './features.ts';
import type { ScoutedFeature, ScoutRole, World } from './role.ts';
import type { Logbook, ScoutCost } from './scout.ts';

const places = worldPlaces();
const FOLDER = join(places.folder, 'scouts');
const CURRENT = join(FOLDER, 'current.json');

export interface ScoutingRun {
	feature: string;
	ground: string;
	folder: string;
}

export function openWorld(): World {
	if (!existsSync(places.runningSite)) throw new Error('First start it: bun run world:start --build');
	const mode = readFileSync(places.runningSite, 'utf8').split(' ')[0] as SiteMode;
	return { database: openWorldDatabase(places), mode };
}

export function featureNamed(name: string): ScoutedFeature {
	const feature = FEATURES.find((one) => one.name === name);
	if (!feature) throw new Error(`The scouts know: ${FEATURES.map((one) => one.name).join(', ')}`);
	return feature;
}

export function roleNamed(feature: ScoutedFeature, name: string | undefined): ScoutRole {
	const role = feature.roles.find((one) => one.name === name);
	if (!role) throw new Error(`The roles are: ${feature.roles.map((one) => one.name).join(', ')}`);
	return role;
}

export function startRun(feature: string, ground: string): ScoutingRun {
	const run = { feature, ground, folder: join(FOLDER, `${feature}-${ground}`) };
	rmSync(run.folder, { recursive: true, force: true });
	mkdirSync(run.folder, { recursive: true });
	writeFileSync(CURRENT, JSON.stringify(run));
	return run;
}

export function currentRun(): ScoutingRun {
	if (!existsSync(CURRENT)) throw new Error('No scouting run has started: bun run scouts:start');
	return JSON.parse(readFileSync(CURRENT, 'utf8'));
}

const logbookFile = ({ folder }: ScoutingRun, role: string) => join(folder, `${role}.json`);

export const hasLogbook = (run: ScoutingRun, role: string): boolean => existsSync(logbookFile(run, role));

export function keepLogbook(run: ScoutingRun, logbook: Logbook): void {
	writeFileSync(logbookFile(run, logbook.role), JSON.stringify(logbook, null, 2));
}

export function keepCost(run: ScoutingRun, role: string, cost: ScoutCost): void {
	const logbook: Logbook = JSON.parse(readFileSync(logbookFile(run, role), 'utf8'));
	keepLogbook(run, { ...logbook, cost });
}

export const logbooksOf = (run: ScoutingRun): Logbook[] =>
	readdirSync(run.folder)
		.filter((file) => file.endsWith('.json'))
		.map((file) => JSON.parse(readFileSync(join(run.folder, file), 'utf8')));
