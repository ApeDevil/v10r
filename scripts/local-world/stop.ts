/** Ends the local world of this checkout and removes everything it wrote: `bun run world:stop`. */
import { rmSync } from 'node:fs';
import { endDatabase } from './world-database.ts';
import { worldPlaces } from './world-places.ts';
import { endProcess } from './world-processes.ts';

const places = worldPlaces();
await endProcess(places, 'site');
await endProcess(places, 'bridge');
await endProcess(places, 'redis');
endDatabase(places);
rmSync(places.folder, { recursive: true, force: true });
console.log(`Removed ${places.folder}`);
