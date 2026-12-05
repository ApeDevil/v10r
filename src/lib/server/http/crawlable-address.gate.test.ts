import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CRAWLABLE_QUERY, PUBLIC_ROUTE_PREFIX } from './crawlable-address.ts';

/**
 * Every public route that reads the query declares its crawlable address.
 *
 * Without the entry the route still works for a person, and silently loses its query for every
 * non-interactive client; with a careless entry it can offer a crawler an address space it never
 * finishes. Either way the decision belongs in `CRAWLABLE_QUERY`, next to its reason.
 */
const ROUTES = join(process.cwd(), 'src/routes');
const PUBLIC_DIR = join(ROUTES, '[[locale=locale]]', '(public)');
const SERVER_FILES = new Set(['+page.server.ts', '+page.ts', '+layout.server.ts', '+layout.ts', '+server.ts']);

function serverFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) return serverFiles(path);
		return SERVER_FILES.has(name) ? [path] : [];
	});
}

const routeIdOf = (file: string) =>
	`/${file
		.slice(ROUTES.length + 1)
		.split('/')
		.slice(0, -1)
		.join('/')}`;

describe('crawlable address gate', () => {
	const readers = serverFiles(PUBLIC_DIR).filter((file) =>
		/\bsearchParams\b|\burl\.search\b/.test(readFileSync(file, 'utf8')),
	);

	it('finds the public routes that read the query', () => {
		expect(readers.length).toBeGreaterThan(5);
	});

	it('has an entry for each of them', () => {
		const undeclared = readers.map(routeIdOf).filter((id) => !(id in CRAWLABLE_QUERY));
		expect(undeclared, 'declare the crawlable query of these routes in crawlable-address.ts').toEqual([]);
	});

	it('lists only routes that exist', () => {
		const missing = Object.keys(CRAWLABLE_QUERY).filter((id) => !existsSync(join(ROUTES, id.slice(1))));
		expect(missing).toEqual([]);
		expect(Object.keys(CRAWLABLE_QUERY).every((id) => id.startsWith(PUBLIC_ROUTE_PREFIX))).toBe(true);
	});
});
