import { existsSync, readFileSync } from 'node:fs';
import { worldPlaces } from '../../scripts/local-world/world-places.ts';

/** The dev server compiles each page on its first visit, so nothing answers in time there. */
export default function requireBuild(): void {
	const { runningSite } = worldPlaces();
	if (!existsSync(runningSite) || !readFileSync(runningSite, 'utf8').startsWith('build '))
		throw new Error('First start it: bun run world:start --build');
}
