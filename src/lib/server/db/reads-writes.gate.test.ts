import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const SERVER = join(process.cwd(), 'src/lib/server');
const WRITE =
	/\b(?:db|tx|handle|database)\s*\.(?:insert|update|delete)\(|\b(?:INSERT INTO|DELETE FROM|UPDATE\s+\w+\.\w+\s+(?:AS\s+\w+\s+)?SET)\b/;

const readModules = readdirSync(SERVER, { recursive: true, encoding: 'utf8' }).filter((path) =>
	/(?:^|\/|-)queries\.ts$/.test(path),
);

describe('the queries/mutations split', () => {
	it('a queries module never writes', () => {
		expect(readModules.filter((path) => WRITE.test(readFileSync(join(SERVER, path), 'utf8')))).toEqual([]);
	});

	it('the scan finds the read modules and recognises a write', () => {
		expect(readModules).toContain('db/desk/queries.ts');
		expect(readModules.length).toBeGreaterThan(20);
		for (const write of [
			'await db.update(passkey)',
			'tx.insert(file)',
			'DELETE FROM retrieval.chunk',
			'UPDATE a.b AS d SET',
		])
			expect(write).toMatch(WRITE);
		for (const read of ['parentIds.delete(id)', ".for('update')", 'db.select()']) expect(read).not.toMatch(WRITE);
	});
});
