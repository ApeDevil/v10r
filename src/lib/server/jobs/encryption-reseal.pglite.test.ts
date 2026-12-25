import { sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { providerKeyLocation } from '#lib/server/ai/connections.ts';
import { providerConnection } from '#lib/server/db/schema/ai/provider-connection.ts';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { sourceConnection } from '#lib/server/db/schema/name-check/source-connection.ts';
import { sourceSecretLocation } from '#lib/server/name-check/connections.ts';
import { encryptAesGcm, keyIdOf, openSecret, parseKeyRing } from '#lib/server/security/aes-gcm.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';

const OLD_KEY = '3f9c2a1b7e4d5c6f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f';
const NEW_KEY = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90';
const LOST_KEY = '9e8d7c6b5a49382716051f2e3d4c5b6a79881726354f4e3d2c1b0a9f8e7d6c5b';
/** Sealed under OLD_KEY before envelopes named their record; opens for any. */
const UNBOUND_ENVELOPE = 'v2:1581b9c2:iBX08aE4zddcQpMv:i2RMT9Q9qh+WeZaAJUv78OXVUH5DQowhbuwAbk2evkzq8FFb7cw=';
const UNBOUND_PLAINTEXT = 'sk-test-before-binding';
const UNTOUCHED = new Date('2026-01-01T00:00:00Z');
const ADMIN = makeUser({ id: 'user-key-admin' });

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	return { db: (await createTestDb()).db };
});

const deployWith = (current: string, previous = '') =>
	Object.assign(process.env, { ENCRYPTION_KEY: current, ENCRYPTION_KEY_PREVIOUS: previous });
const before = { current: process.env.ENCRYPTION_KEY, previous: process.env.ENCRYPTION_KEY_PREVIOUS };
deployWith(OLD_KEY);

const { encryptionReseal } = await import('./encryption-reseal');
const { db } = await import('#lib/server/db/index.ts');
const { replaceProviderKeyEnvelope } = await import('#lib/server/db/ai/provider-connections.ts');
const { replaceNameSourceSecretEnvelope } = await import('#lib/server/db/name-check/source-connections.ts');

const providerRow = async () => (await db.select().from(providerConnection))[0];
const sourceRow = async () => (await db.select().from(sourceConnection))[0];

async function storeSecrets(
	providerKey: string,
	sourceKey: string,
	{ provider, source } = { provider: 'provider-secret', source: 'source-secret' },
) {
	const owned = { enabled: true, version: 7, updatedAt: UNTOUCHED, updatedBy: ADMIN.id };
	await db.insert(providerConnection).values({
		...owned,
		provider: 'groq',
		modelId: 'model',
		apiKeyCiphertext: await encryptAesGcm(provider, parseKeyRing(providerKey), providerKeyLocation('groq')),
	});
	await db.insert(sourceConnection).values({
		...owned,
		vendor: 'tavily',
		secretCiphertext: await encryptAesGcm(source, parseKeyRing(sourceKey), sourceSecretLocation('tavily')),
	});
}

beforeEach(async () => {
	await db.delete(providerConnection);
	await db.delete(sourceConnection);
	await db.delete(user);
	await db.insert(user).values([ADMIN]);
});
afterEach(() => {
	for (const [name, value] of [
		['ENCRYPTION_KEY', before.current],
		['ENCRYPTION_KEY_PREVIOUS', before.previous],
	] as const) {
		if (value === undefined) delete process.env[name];
		else process.env[name] = value;
	}
});

describe('key rotation over the stored credentials', () => {
	it('moves every table onto the new key, after which the old key can leave the ring', async () => {
		await storeSecrets(OLD_KEY, OLD_KEY);
		deployWith(NEW_KEY, OLD_KEY);

		expect(await encryptionReseal()).toBe(2);
		expect(await encryptionReseal()).toBe(0);

		const provider = await providerRow();
		const source = await sourceRow();
		const newRing = parseKeyRing(NEW_KEY);
		for (const envelope of [provider.apiKeyCiphertext, source.secretCiphertext]) {
			expect(envelope?.split(':')[1]).toBe(await keyIdOf(NEW_KEY));
		}
		expect((await openSecret(provider.apiKeyCiphertext, newRing, providerKeyLocation('groq'))).plaintext).toBe(
			'provider-secret',
		);
		expect((await openSecret(source.secretCiphertext, newRing, sourceSecretLocation('tavily'))).plaintext).toBe(
			'source-secret',
		);
		for (const row of [provider, source]) expect(row).toMatchObject({ version: 7, updatedAt: UNTOUCHED });
	});

	it('fails when a key left the ring too early, still moves the rest and leaves the unreadable envelope as it was', async () => {
		await storeSecrets(LOST_KEY, OLD_KEY);
		const unreadable = (await providerRow()).apiKeyCiphertext;
		deployWith(NEW_KEY, OLD_KEY);

		await expect(encryptionReseal()).rejects.toThrow(/1 stored secret\(s\).*re-sealed 1/);
		expect((await providerRow()).apiKeyCiphertext).toBe(unreadable);
		expect((await sourceRow()).secretCiphertext?.split(':')[1]).toBe(await keyIdOf(NEW_KEY));

		deployWith(NEW_KEY, LOST_KEY);
		expect(await encryptionReseal()).toBe(1);
		const recovered = await openSecret(
			(await providerRow()).apiKeyCiphertext,
			parseKeyRing(NEW_KEY),
			providerKeyLocation('groq'),
		);
		expect(recovered.plaintext).toBe('provider-secret');
	});

	it('keeps Unicode and a leading byte order mark in both tables', async () => {
		const secrets = { provider: '\uFEFFsk-ключ-🔑', source: '\uFEFFe\u0301-ß ' };
		await storeSecrets(OLD_KEY, OLD_KEY, secrets);
		deployWith(NEW_KEY, OLD_KEY);

		expect(await encryptionReseal()).toBe(2);

		const ring = parseKeyRing(NEW_KEY);
		const provider = await openSecret((await providerRow()).apiKeyCiphertext, ring, providerKeyLocation('groq'));
		const source = await openSecret((await sourceRow()).secretCiphertext, ring, sourceSecretLocation('tavily'));
		expect({ provider: provider.plaintext, source: source.plaintext }).toEqual(secrets);
	});

	it('leaves a credential whose write fails as it was, and the next run moves it', async () => {
		await storeSecrets(OLD_KEY, OLD_KEY);
		const stored = await sourceRow();
		deployWith(NEW_KEY, OLD_KEY);
		await db.execute(
			sql`ALTER TABLE name_check.source_connection ADD CONSTRAINT refuse_new_envelope CHECK (secret_ciphertext = ${sql.raw(`'${stored.secretCiphertext}'`)})`,
		);
		try {
			await expect(encryptionReseal()).rejects.toThrow();
			expect(await sourceRow()).toEqual(stored);
			const stillOpens = await openSecret(
				stored.secretCiphertext,
				parseKeyRing(NEW_KEY, OLD_KEY),
				sourceSecretLocation('tavily'),
			);
			expect(stillOpens).toMatchObject({ plaintext: 'source-secret', stale: true });
		} finally {
			await db.execute(sql`ALTER TABLE name_check.source_connection DROP CONSTRAINT refuse_new_envelope`);
		}

		expect(await encryptionReseal()).toBe(1);
		const moved = await openSecret(
			(await sourceRow()).secretCiphertext,
			parseKeyRing(NEW_KEY),
			sourceSecretLocation('tavily'),
		);
		expect(moved).toMatchObject({ plaintext: 'source-secret', stale: false });
	});

	it('binds credentials stored before binding to their own record, without a new key', async () => {
		await storeSecrets(OLD_KEY, OLD_KEY);
		await db.update(providerConnection).set({ apiKeyCiphertext: UNBOUND_ENVELOPE });
		await db.update(sourceConnection).set({ secretCiphertext: UNBOUND_ENVELOPE });
		deployWith(OLD_KEY);

		expect(await encryptionReseal()).toBe(2);
		expect(await encryptionReseal()).toBe(0);

		const ring = parseKeyRing(OLD_KEY);
		const provider = await providerRow();
		const source = await sourceRow();
		for (const [envelope, own, foreign] of [
			[provider.apiKeyCiphertext, providerKeyLocation('groq'), sourceSecretLocation('tavily')],
			[source.secretCiphertext, sourceSecretLocation('tavily'), providerKeyLocation('groq')],
		] as const) {
			expect(await openSecret(envelope, ring, own)).toMatchObject({ plaintext: UNBOUND_PLAINTEXT, stale: false });
			expect(await openSecret(envelope, ring, foreign)).toMatchObject({ plaintext: null, status: 'undecryptable' });
		}
		for (const row of [provider, source]) expect(row).toMatchObject({ version: 7, updatedAt: UNTOUCHED });
	});

	it('reports a credential copied from another record and leaves it as it was', async () => {
		await storeSecrets(OLD_KEY, OLD_KEY);
		const copied = (await providerRow()).apiKeyCiphertext;
		await db.update(sourceConnection).set({ secretCiphertext: copied });
		deployWith(NEW_KEY, OLD_KEY);

		await expect(encryptionReseal()).rejects.toThrow(/1 stored secret\(s\).*re-sealed 1/);
		expect((await sourceRow()).secretCiphertext).toBe(copied);
	});

	it('keeps a credential an administrator replaced after the sweep had read the old one', async () => {
		await storeSecrets(NEW_KEY, NEW_KEY);
		const saved = { provider: (await providerRow()).apiKeyCiphertext, source: (await sourceRow()).secretCiphertext };
		const swept = { from: 'the envelope the sweep read', to: 'the same old secret, sealed again' };

		expect(await replaceProviderKeyEnvelope(db, { provider: 'groq', ...swept })).toBe(false);
		expect(await replaceNameSourceSecretEnvelope(db, { vendor: 'tavily', ...swept })).toBe(false);
		expect((await providerRow()).apiKeyCiphertext).toBe(saved.provider);
		expect((await sourceRow()).secretCiphertext).toBe(saved.source);
	});
});
