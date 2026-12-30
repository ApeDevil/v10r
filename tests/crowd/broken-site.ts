import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import type { WorldPlaces } from '../../scripts/local-world/world-places.ts';
import type { BrokenRule } from './gathering.ts';

const DEV_SERVER_NOTICES_MS = 1_500;

export function breakCode(source: string, { file, code, brokenCode }: BrokenRule): string {
	const found = source.split(code).length - 1;
	if (found !== 1) throw new Error(`${file} contains this ${found} times instead of once: ${code}`);
	return source.replace(code, () => brokenCode);
}

/**
 * Changes one file of the copy the dev server runs from, never the checkout. The world forgets what its copy
 * holds until the file is whole again, so a run that is killed here ends in a fresh copy at the next start.
 */
export async function withBrokenRule<Result>(
	places: WorldPlaces,
	broken: BrokenRule,
	play: () => Promise<Result>,
): Promise<Result> {
	const file = join(places.copy, broken.file);
	const whole = readFileSync(file, 'utf8');
	const brokenSource = breakCode(whole, broken);
	const records = [places.copiedSources, places.runningSite].map((path) => [path, readFileSync(path, 'utf8')] as const);
	for (const [path] of records) rmSync(path);
	writeFileSync(file, brokenSource);
	try {
		await setTimeout(DEV_SERVER_NOTICES_MS);
		return await play();
	} finally {
		writeFileSync(file, whole);
		await setTimeout(DEV_SERVER_NOTICES_MS);
		for (const [path, record] of records) writeFileSync(path, record);
	}
}
