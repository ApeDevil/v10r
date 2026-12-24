import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const SERVER = 'src/lib/server';
const AUTHORITATIVE = ['auth', 'security', 'abuse', 'payments', 'reserve', 'privacy'];
const READS_THROUGH_CACHE = /\b(?:readThrough|readTiered|definePolicy)\b/;

const sourcesUnder = (dir: string) =>
	readdirSync(dir, { recursive: true, encoding: 'utf8' })
		.filter((file) => file.endsWith('.ts') && !file.includes('.test.'))
		.map((file) => join(dir, file));

describe('what may be served stale', () => {
	it.each(AUTHORITATIVE)('%s never reads its state through the cache', (domain) => {
		const sources = sourcesUnder(join(SERVER, domain));
		expect(sources.length).toBeGreaterThan(0);
		expect(sources.filter((file) => READS_THROUGH_CACHE.test(readFileSync(file, 'utf8')))).toEqual([]);
	});

	it('recognises a cached read', () => {
		expect(READS_THROUGH_CACHE.test("await readThrough(policy, { id: 'grants' }, load)")).toBe(true);
	});
});
