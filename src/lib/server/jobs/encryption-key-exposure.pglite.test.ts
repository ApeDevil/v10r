import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { inspect } from 'node:util';
import type { PGlite } from '@electric-sql/pglite';
import { stringify } from 'devalue';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';

const FIRST_KEY = '3f9c2a1b7e4d5c6f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f';
const ROTATED_KEY = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90';
const LOST_KEY = '9e8d7c6b5a49382716051f2e3d4c5b6a79881726354f4e3d2c1b0a9f8e7d6c5b';
const RING_KEYS = [FIRST_KEY, ROTATED_KEY, LOST_KEY];
const ADMIN = makeUser({ id: 'user-key-exposure' });

const store = vi.hoisted(() => ({ client: undefined as PGlite | undefined }));
vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	store.client = client;
	return { db };
});
vi.mock('#lib/server/http/guards.ts', () => ({ requireAdmin: () => ({ user: ADMIN, session: {} }) }));
vi.mock('#lib/server/http/rate-limit.ts', () => ({
	createLimiter: () => ({ limit: async () => ({ success: true, reset: 0 }) }),
}));

const before = { current: process.env.ENCRYPTION_KEY, previous: process.env.ENCRYPTION_KEY_PREVIOUS };
const deployWith = (current: string, previous = '') =>
	Object.assign(process.env, { ENCRYPTION_KEY: current, ENCRYPTION_KEY_PREVIOUS: previous });
deployWith(FIRST_KEY);

const ROOT = resolve(import.meta.dirname, '../../../..');
const ADMIN_ROUTES = '../../../routes/[[locale=locale]]/admin';
const { db } = await import('#lib/server/db/index.ts');
const { runJob } = await import('./runner');
const pages = {
	provider: await import(`${ADMIN_ROUTES}/ai/models/+page.server.ts`),
	source: await import(`${ADMIN_ROUTES}/name-check/+page.server.ts`),
};

function spellingsOf(key: string): string[] {
	const bytes = Buffer.from(key, 'hex');
	const unpadded = (text: string) => text.replace(/=+$/, '');
	return [
		key,
		key.toUpperCase(),
		bytes.toString('latin1'),
		inspect(bytes).slice('<Buffer '.length, -1),
		unpadded(bytes.toString('base64')),
		bytes.toString('base64url'),
		unpadded(Buffer.from(key).toString('base64')),
	];
}
const keysIn = (text: string) => RING_KEYS.filter((key) => spellingsOf(key).some((form) => text.includes(form)));

async function wholeDatabase(): Promise<string> {
	const client = store.client as PGlite;
	const tables = await client.query<{ name: string }>(
		`SELECT format('%I.%I', schemaname, tablename) AS name FROM pg_tables
		 WHERE schemaname NOT IN ('pg_catalog', 'information_schema')`,
	);
	const contents = await Promise.all(
		tables.rows.map(async ({ name }) => {
			const { rows } = await client.query<{ content: string }>(`SELECT t::text AS content FROM ${name} t`);
			return rows.map((row) => `${name} ${row.content}`).join('\n');
		}),
	);
	return contents.join('\n');
}

const responses: string[] = [];
const logged: string[] = [];

async function submit(page: keyof typeof pages, action: string, fields: Record<string, string>) {
	const body = new FormData();
	for (const [name, value] of Object.entries(fields)) body.set(name, value);
	const result = await pages[page].actions[action]({
		locals: {},
		request: { formData: async () => body },
		getClientAddress: () => '127.0.0.1',
	});
	responses.push(stringify(result?.data ?? result));
	return result;
}

async function openPages() {
	for (const page of Object.values(pages)) responses.push(stringify(await page.load({ locals: {} })));
}

const saveProvider = (version: number) =>
	submit('provider', 'save', {
		provider: 'groq',
		enabled: 'true',
		modelId: 'model',
		apiKey: 'provider-secret',
		version: String(version),
	});
const saveSource = (version: number) =>
	submit('source', 'save', { vendor: 'tavily', enabled: 'true', secret: 'source-secret', version: String(version) });

beforeAll(async () => {
	for (const level of ['log', 'info', 'warn', 'error'] as const) {
		vi.spyOn(console, level).mockImplementation((...parts) => {
			logged.push(parts.map((part) => (typeof part === 'string' ? part : inspect(part, { depth: null }))).join(' '));
		});
	}
	await db.insert(user).values([ADMIN]);
});
afterAll(async () => {
	vi.restoreAllMocks();
	await store.client?.close();
	for (const [name, value] of [
		['ENCRYPTION_KEY', before.current],
		['ENCRYPTION_KEY_PREVIOUS', before.previous],
	] as const) {
		if (value === undefined) delete process.env[name];
		else process.env[name] = value;
	}
});

describe('the keys of the ring', () => {
	it('stay out of every table, response and log line through save, rotation, a lost key and a bad key', async () => {
		expect(await saveProvider(0)).toMatchObject({ saved: { version: 1 } });
		expect(await saveSource(0)).toMatchObject({ saved: { version: 1 } });
		await openPages();

		deployWith(ROTATED_KEY, FIRST_KEY);
		await openPages();
		expect((await runJob('encryption-reseal', 'manual')).status).toBe('success');
		await openPages();

		deployWith(LOST_KEY);
		expect((await runJob('encryption-reseal', 'manual')).status).not.toBe('success');
		await openPages();

		deployWith(`${LOST_KEY}ff`, ROTATED_KEY);
		expect(await saveProvider(1)).toMatchObject({ status: 500 });
		expect(await saveSource(1)).toMatchObject({ status: 500 });
		await openPages();

		const database = await wholeDatabase();
		expect(database).toContain('v3:');
		expect(database).toContain('ai.provider.save');
		expect(responses).toHaveLength(14);
		expect(responses.join('\n')).toContain('undecryptable');
		expect(keysIn(database)).toEqual([]);
		expect(keysIn(responses.join('\n'))).toEqual([]);
		expect(keysIn(logged.join('\n'))).toEqual([]);
	});

	it('would be found in any spelling, in any table and inside a logged object', async () => {
		for (const key of RING_KEYS) {
			for (const form of spellingsOf(key)) expect(keysIn(`before ${form} after`)).toEqual([key]);
		}
		await db.insert(user).values([makeUser({ id: 'user-planted', name: LOST_KEY })]);
		expect(keysIn(await wholeDatabase())).toEqual([LOST_KEY]);

		const alreadyLogged = logged.length;
		console.error('planted', { ring: { current: { bytes: Buffer.from(FIRST_KEY, 'hex') } } });
		console.error(new Error('planted', { cause: { key: ROTATED_KEY } }));
		expect(keysIn(logged.slice(alreadyLogged).join('\n'))).toEqual([FIRST_KEY, ROTATED_KEY]);
	});

	it('are read only by the modules this file runs', () => {
		const sources = readdirSync(join(ROOT, 'src'), { recursive: true, encoding: 'utf8' }).filter(
			(path) => /\.(ts|svelte|js)$/.test(path) && !/\.test\.ts$|paraglide/.test(path),
		);
		const files = (pattern: RegExp) =>
			sources.filter((path) => pattern.test(readFileSync(join(ROOT, 'src', path), 'utf8'))).sort();

		expect(files(/import[^;]*\bENCRYPTION_KEY\b[^;]*from '\$app\/env|env\??\.ENCRYPTION_KEY\b/)).toEqual([
			'lib/server/security/encryption-key.ts',
			'lib/server/test/vitest.setup.ts',
		]);
		expect(files(/\bgetEncryptionKeyRing\(\)/)).toEqual([
			'lib/server/ai/connection-settings.ts',
			'lib/server/ai/index.ts',
			'lib/server/jobs/encryption-reseal.ts',
			'lib/server/name-check/connection-settings.ts',
			'lib/server/name-check/index.ts',
			'lib/server/security/encryption-key.ts',
			'routes/[[locale=locale]]/admin/ai/models/+page.server.ts',
			'routes/[[locale=locale]]/admin/name-check/+page.server.ts',
		]);
	});
});
