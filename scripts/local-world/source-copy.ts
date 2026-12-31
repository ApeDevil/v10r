import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { WorldPlaces } from './world-places.ts';

const SEED_TYPES = 'src/lib/server/tribe/registered-seed-types.ts';
const NOT_PART_OF_THE_SITE = /^(tests|scripts\/audio|\.claude|\.github)\/|\.test\.ts$/;
const APP_SEED_TYPES = 'src/lib/server/tribe/app-seed-types.ts';

function sourceFiles(checkout: string): string[] {
	return execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], {
		cwd: checkout,
		encoding: 'utf8',
		maxBuffer: 64 * 1024 * 1024,
	})
		.split('\0')
		.filter((file) => file && !/^\.env(\.|$)/.test(file) && existsSync(join(checkout, file)));
}

export function sourceState(checkout: string): string {
	const state = createHash('sha256');
	for (const file of sourceFiles(checkout).filter((name) => !NOT_PART_OF_THE_SITE.test(name))) {
		const { mtimeMs, size } = statSync(join(checkout, file));
		state.update(`${file}\0${size}\0${mtimeMs}\n`);
	}
	return state.digest('hex');
}

/**
 * The site runs from a copy, so nothing of the local world can reach the checkout or a build made in it.
 * No `.env` file is copied: the site knows only the variables it is started with.
 */
export function copySources(checkout: string, { copy, copiedSources }: WorldPlaces): string {
	const state = sourceState(checkout);
	if (existsSync(copiedSources) && readFileSync(copiedSources, 'utf8') === state) return state;
	rmSync(copiedSources, { force: true });
	rmSync(copy, { recursive: true, force: true });
	mkdirSync(copy, { recursive: true });
	for (const file of sourceFiles(checkout)) {
		mkdirSync(dirname(join(copy, file)), { recursive: true });
		cpSync(join(checkout, file), join(copy, file));
	}
	execFileSync('cp', ['-al', join(checkout, 'node_modules'), join(copy, 'node_modules')]);
	for (const cache of ['.cache', '.vite']) rmSync(join(copy, 'node_modules', cache), { recursive: true, force: true });
	addTestSeed(checkout, copy);
	writeFileSync(copiedSources, state);
	return state;
}

function addTestSeed(checkout: string, copy: string): void {
	renameSync(join(copy, SEED_TYPES), join(copy, APP_SEED_TYPES));
	cpSync(join(checkout, 'scripts/local-world/overlay'), copy, { recursive: true });
}
