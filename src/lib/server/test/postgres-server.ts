import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';

const DEBIAN_SERVERS = '/usr/lib/postgresql';
const { OPEN, CLOSED } = WebSocket;
export const SUPERUSER = 'postgres';
export const SOCKET_FILE = '.s.PGSQL.5432';

export function serverPrograms(): string {
	const newestFirst = existsSync(DEBIAN_SERVERS)
		? readdirSync(DEBIAN_SERVERS)
				.sort((a, b) => Number(b) - Number(a))
				.map((version) => join(DEBIAN_SERVERS, version, 'bin'))
		: [];
	const folders = [...(process.env.PATH ?? '').split(':').filter(Boolean), ...newestFirst];
	const found = folders.find((folder) => ['initdb', 'postgres'].every((program) => existsSync(join(folder, program))));
	if (!found) throw new Error('The PostgreSQL server programs (initdb, postgres) are not on PATH.');
	return found;
}

/** PostgreSQL refuses to run as root, so root hands the server to the `postgres` account. */
export function serverAccount(): { uid: number; gid: number } | undefined {
	if (process.getuid?.() !== 0) return undefined;
	const idOf = (flag: string) => Number(execFileSync('id', [flag, SUPERUSER], { encoding: 'utf8' }));
	return { uid: idOf('-u'), gid: idOf('-g') };
}

export function createCluster(data: string, signIn: readonly string[] = ['-A', 'trust']): void {
	execFileSync(
		join(serverPrograms(), 'initdb'),
		['-D', data, '-U', SUPERUSER, ...signIn, '-E', 'UTF8', '--locale=C', '--no-sync'],
		{ ...serverAccount(), cwd: dirname(data), stdio: 'pipe' },
	);
}

/** Carries the driver's bytes to one Unix socket whatever address it asks for, so no other database is reachable. */
export function socketTransport(socketPath: string) {
	return class extends EventTarget {
		binaryType = 'arraybuffer';
		readonly #socket = net
			.createConnection(socketPath, () => this.dispatchEvent(new Event('open')))
			.on('data', (chunk) => this.dispatchEvent(new MessageEvent('message', { data: new Uint8Array(chunk).buffer })))
			.on('error', (cause) => this.dispatchEvent(Object.assign(new Event('error'), { message: cause.message })))
			.on('close', () => this.dispatchEvent(new Event('close')));

		get readyState() {
			return this.#socket.readyState === 'open' ? OPEN : CLOSED;
		}
		send(bytes: Uint8Array) {
			this.#socket.write(bytes);
		}
		close() {
			this.#socket.end();
		}
	};
}
