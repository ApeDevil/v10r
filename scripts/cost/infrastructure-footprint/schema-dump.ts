import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite/vector';
import { eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import type { TestProject } from 'vitest/node';
import { localeRegconfig } from '../../../src/lib/server/db/regconfig';
import * as schema from '../../../src/lib/server/db/schema';
import { runSeed } from '../../../src/lib/server/db/seed';
import buildSchema from '../../../src/lib/server/test/pglite-schema.setup.ts';

const target = process.argv[2];
if (!target) throw new Error('schema-dump: name the directory to write to');

const provided: Record<string, string> = {};
const project = {
	provide: (key: string, value: string) => {
		provided[key] = value;
	},
} as unknown as TestProject;
const discard = await buildSchema(project);
copyFileSync(provided.pgliteSchemaDump, `${target}/schema.tar`);
discard();

const client = new PGlite({
	loadDataDir: new Blob([readFileSync(`${target}/schema.tar`)]),
	extensions: { vector },
});
await client.exec(`SET search_path TO ${provided.pgliteSearchPath}`);
const db = drizzle(client, { schema });
await db.insert(schema.user).values({ id: 'footprint-author', name: 'Author', email: 'author@example.test' });
await runSeed(db as unknown as Parameters<typeof runSeed>[0]);
const { revision } = schema;
for (const locale of ['en', 'de', 'ru'] as const)
	await db
		.update(revision)
		.set({ searchVector: sql`to_tsvector(${localeRegconfig(locale)}::regconfig, title || ' ' || markdown)` })
		.where(eq(revision.locale, locale));
writeFileSync(`${target}/database.tar`, Buffer.from(await (await client.dumpDataDir('none')).arrayBuffer()));
writeFileSync(`${target}/search-path.txt`, provided.pgliteSearchPath);
await client.close();
