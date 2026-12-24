import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROUTES = join(process.cwd(), 'src', 'routes');
const HAND_READ_PAGE = /searchParams\.get\(\s*['"`](page|pageSize)['"`]\s*\)/;
const BOUNDED_READER = /\b(readPage|parsePagination)\(/;

const handReadPages = (sources: readonly { path: string; source: string }[]) =>
	sources.filter(({ source }) => HAND_READ_PAGE.test(source)).map(({ path }) => path);

const serverRoutes = (readdirSync(ROUTES, { recursive: true }) as string[])
	.filter((path) => /\+[a-z.]*server\.ts$/.test(path))
	.map((path) => ({ path, source: readFileSync(join(ROUTES, path), 'utf8') }));

describe('page parameter', () => {
	it('is read through readPage or parsePagination in every server route', () => {
		expect(serverRoutes.filter(({ source }) => BOUNDED_READER.test(source)).length).toBeGreaterThan(5);
		expect(handReadPages(serverRoutes), 'a hand-read page reaches OFFSET as 1.5 or 1e21 and the query fails').toEqual(
			[],
		);
	});

	it('reports a route that parses the page itself', () => {
		const planted = { path: 'planted/+page.server.ts', source: "Number(url.searchParams.get('page')) || 1" };
		expect(handReadPages([planted])).toEqual([planted.path]);
	});
});
