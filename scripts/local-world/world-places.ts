import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export const SITE_PORT = 5190;
export const BRIDGE_PORT = 5191;
export const TRANSCRIBER_PORT = 5192;
export const SITE_ORIGIN = `http://localhost:${SITE_PORT}`;
export const BRIDGE_ORIGIN = `http://127.0.0.1:${BRIDGE_PORT}`;
export const TRANSCRIBER_ORIGIN = `http://127.0.0.1:${TRANSCRIBER_PORT}`;

export const DATABASE_PASSWORD = 'local';

export const CHECKOUT = resolve(import.meta.dirname, '../..');

export function worldPlaces(checkout = CHECKOUT) {
	const folder = join(tmpdir(), `v10r-local-world-${createHash('sha256').update(checkout).digest('hex').slice(0, 8)}`);
	const postgres = join(folder, 'postgres');
	return {
		folder,
		copy: join(folder, 'copy'),
		copiedSources: join(folder, 'copied-sources'),
		builtSources: join(folder, 'built-sources'),
		runningSite: join(folder, 'running-site'),
		postgres,
		postgresData: join(postgres, 'data'),
		loadedSchema: join(folder, 'loaded-schema'),
		redisSocket: join(folder, 'redis.sock'),
		logs: join(folder, 'logs'),
		processes: join(folder, 'processes'),
	};
}

export type WorldPlaces = ReturnType<typeof worldPlaces>;
