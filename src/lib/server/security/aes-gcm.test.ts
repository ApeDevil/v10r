import { createCipheriv, createDecipheriv } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
	type CredentialLocation,
	decryptAesGcm,
	EncryptionError,
	encryptAesGcm,
	keyIdOf,
	openEnvelope,
	openSecret,
	parseEncryptionKey,
	parseKeyRing,
	resealEnvelope,
	tryParseKeyRing,
} from './aes-gcm';
import { resealEnvelopes } from './envelope-reseal';

const KEY = '3f9c2a1b7e4d5c6f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f';
const OTHER_KEY = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90';
const THIRD_KEY = '9e8d7c6b5a49382716051f2e3d4c5b6a79881726354f4e3d2c1b0a9f8e7d6c5b';

const RING = parseKeyRing(KEY);
const OTHER_RING = parseKeyRing(OTHER_KEY);
/** After a rotation: OTHER_KEY is current, KEY still opens what it sealed. */
const ROTATED = parseKeyRing(OTHER_KEY, KEY);

/**
 * Produced by the pre-extraction `notifications/crypto.ts` (`encrypt()` under KEY) on
 * 2026-09-11, before envelopes named their key. This vector is what proves the ring still
 * opens every envelope written before it.
 */
const LEGACY_VECTOR = 'MR3AG3VIaj1e8QIl:nYhmE5k7i8NzImg1cQkJmmCRGfLtuSjwdBWpfMYa37Wk2AsIOabzKyfeeiw=';
const LEGACY_PLAINTEXT = 'sk-test-plaintext-for-vector';

/** Sealed under KEY on 2026-12-25, the last day an envelope named its key but not its record. */
const UNBOUND_VECTOR = 'v2:1581b9c2:iBX08aE4zddcQpMv:i2RMT9Q9qh+WeZaAJUv78OXVUH5DQowhbuwAbk2evkzq8FFb7cw=';
const UNBOUND_PLAINTEXT = 'sk-test-before-binding';

/** Sealed under KEY for HERE: what a changed encoding of the record would make unreadable. */
const BOUND_VECTOR = 'v3:1581b9c2:QGd0e8KLLN8PA4AZ:h2hwzmbuiEE5BfKDgEcAlZGwdiMljxUyuzxDiGY=';

const HERE: CredentialLocation = { column: 'test.connection.key', row: 'groq' };
const OTHER_ROW: CredentialLocation = { ...HERE, row: 'google' };
const OTHER_COLUMN: CredentialLocation = { ...HERE, column: 'test.source.secret' };

const EXACT_SECRETS = {
	'a leading byte order mark': '\uFEFFsk-marked',
	'two leading byte order marks': '\uFEFF\uFEFFsk-marked',
	'a byte order mark alone': '\uFEFF',
	'Unicode of every encoded length': 'sk-ß-ключ-鍵-🔑',
	'composed and decomposed letters': '\u00E9e\u0301',
	'surrounding white space and control characters': ' \t\u0000sk\r\n\u00A0',
	'the replacement character itself': 'sk-\uFFFD',
	'the shape of an envelope': LEGACY_VECTOR,
	'no characters': '',
};
const NOT_UTF_8 = Uint8Array.of(0xef, 0xbb, 0xbf, 0x73, 0xff, 0xfe, 0x00, 0xc3);

const GCM_TAG_BYTES = 16;

function sealedBeforeTheRing(plaintext: Uint8Array): string {
	const nonce = Buffer.alloc(12, 7);
	const cipher = createCipheriv('aes-256-gcm', Buffer.from(KEY, 'hex'), nonce);
	const sealed = Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);
	return `${nonce.toString('base64')}:${sealed.toString('base64')}`;
}

function sealedBytes(envelope: string, keyHex: string, { column, row }: CredentialLocation): string {
	const [nonce, sealed] = envelope
		.split(':')
		.slice(-2)
		.map((part) => Buffer.from(part, 'base64')) as [Buffer, Buffer];
	const decipher = createDecipheriv('aes-256-gcm', Buffer.from(keyHex, 'hex'), nonce);
	decipher.setAAD(Buffer.from(JSON.stringify([column, row])));
	decipher.setAuthTag(sealed.subarray(-GCM_TAG_BYTES));
	return Buffer.concat([decipher.update(sealed.subarray(0, -GCM_TAG_BYTES)), decipher.final()]).toString('hex');
}

describe('aes-gcm', () => {
	it('opens a pre-ring envelope with any key of the ring, and calls it stale', async () => {
		await expect(decryptAesGcm(LEGACY_VECTOR, RING, HERE)).resolves.toBe(LEGACY_PLAINTEXT);
		await expect(openEnvelope(LEGACY_VECTOR, ROTATED, HERE)).resolves.toEqual({
			plaintext: LEGACY_PLAINTEXT,
			stale: true,
		});
		await expect(openEnvelope(LEGACY_VECTOR, RING, HERE)).resolves.toEqual({
			plaintext: LEGACY_PLAINTEXT,
			stale: true,
		});
	});

	it('seals as v3:<kid>:nonce:ciphertext with a 12-byte nonce and the current key id', async () => {
		const stored = await encryptAesGcm('gsk_example_key', RING, HERE);
		expect(stored).toMatch(/^v3:[0-9a-f]{8}:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$/);
		const [, kid, nonce] = stored.split(':');
		expect(kid).toBe(await keyIdOf(KEY));
		expect(atob(nonce as string)).toHaveLength(12);
		await expect(openEnvelope(stored, RING, HERE)).resolves.toEqual({ plaintext: 'gsk_example_key', stale: false });
	});

	it('opens an envelope only for the record it was sealed for', async () => {
		const stored = await encryptAesGcm('secret', RING, HERE);
		await expect(decryptAesGcm(stored, RING, { ...HERE })).resolves.toBe('secret');
		for (const elsewhere of [OTHER_ROW, OTHER_COLUMN]) {
			await expect(decryptAesGcm(stored, RING, elsewhere)).rejects.toMatchObject({ kind: 'decrypt_failed' });
			await expect(openSecret(stored, RING, elsewhere)).resolves.toEqual({
				plaintext: null,
				status: 'undecryptable',
				stale: false,
			});
		}
	});

	it('keeps two records apart whose names join to the same text', async () => {
		const stored = await encryptAesGcm('secret', RING, { column: 'a', row: 'bc' });
		await expect(decryptAesGcm(stored, RING, { column: 'ab', row: 'c' })).rejects.toMatchObject({
			kind: 'decrypt_failed',
		});
	});

	it('refuses a bound envelope relabelled as an older, unbound one', async () => {
		const [, kid, nonce, ciphertext] = (await encryptAesGcm('secret', RING, HERE)).split(':');
		for (const relabelled of [`v2:${kid}:${nonce}:${ciphertext}`, `${nonce}:${ciphertext}`]) {
			await expect(decryptAesGcm(relabelled, RING, OTHER_ROW)).rejects.toMatchObject({ kind: 'decrypt_failed' });
		}
	});

	it('opens what was sealed before envelopes named their record, and calls it stale', async () => {
		await expect(openEnvelope(UNBOUND_VECTOR, RING, HERE)).resolves.toEqual({
			plaintext: UNBOUND_PLAINTEXT,
			stale: true,
		});
	});

	it('opens a bound envelope stored by an earlier release', async () => {
		await expect(openEnvelope(BOUND_VECTOR, RING, HERE)).resolves.toEqual({
			plaintext: 'sk-test-bound',
			stale: false,
		});
	});

	it.each(Object.entries(EXACT_SECRETS))('opens exactly the text it sealed: %s', async (_, secret) => {
		const stored = await encryptAesGcm(secret, RING, HERE);
		expect(sealedBytes(stored, KEY, HERE)).toBe(Buffer.from(secret).toString('hex'));
		await expect(openEnvelope(stored, RING, HERE)).resolves.toEqual({ plaintext: secret, stale: false });
	});

	it('derives a stable key id that differs per key', async () => {
		expect(await keyIdOf(KEY)).toBe(await keyIdOf(KEY));
		expect(await keyIdOf(KEY)).not.toBe(await keyIdOf(OTHER_KEY));
	});

	it('opens an envelope by the key it names after a rotation, and marks it stale', async () => {
		const sealedBefore = await encryptAesGcm('secret', RING, HERE);
		await expect(openEnvelope(sealedBefore, ROTATED, HERE)).resolves.toEqual({ plaintext: 'secret', stale: true });
		const sealedAfter = await encryptAesGcm('secret', ROTATED, HERE);
		await expect(openEnvelope(sealedAfter, ROTATED, HERE)).resolves.toEqual({ plaintext: 'secret', stale: false });
	});

	it('never yields plaintext when the named key left the ring', async () => {
		const stored = await encryptAesGcm('secret', RING, HERE);
		await expect(decryptAesGcm(stored, OTHER_RING, HERE)).rejects.toMatchObject({ kind: 'decrypt_failed' });
		await expect(decryptAesGcm(stored, OTHER_RING, HERE)).rejects.toThrow(/not in this deployment's key ring/);
	});

	it('refuses a tampered envelope', async () => {
		const stored = await encryptAesGcm('secret', RING, HERE);
		const [v, kid, nonce, ct] = stored.split(':') as [string, string, string, string];
		const flipped = `${v}:${kid}:${nonce}:${ct.slice(0, -4)}${ct.slice(-4) === 'AAAA' ? 'BBBB' : 'AAAA'}`;
		await expect(decryptAesGcm(flipped, RING, HERE)).rejects.toBeInstanceOf(EncryptionError);
	});

	it('reports malformed storage without touching the key', async () => {
		await expect(decryptAesGcm('not-an-envelope', RING, HERE)).rejects.toMatchObject({ kind: 'malformed_ciphertext' });
		await expect(decryptAesGcm('YWJj:!!!', RING, HERE)).rejects.toMatchObject({ kind: 'malformed_ciphertext' });
		await expect(decryptAesGcm('v2:nothex!:YWJj:YWJj', RING, HERE)).rejects.toMatchObject({
			kind: 'malformed_ciphertext',
		});
		await expect(decryptAesGcm('v4:00000000:YWJj:YWJj', RING, HERE)).rejects.toMatchObject({
			kind: 'malformed_ciphertext',
		});
	});

	it('rejects short, non-hex and placeholder keys', () => {
		expect(() => parseEncryptionKey(undefined)).toThrow(EncryptionError);
		expect(() => parseEncryptionKey('abc')).toThrow(/64-character/);
		expect(() => parseEncryptionKey('z'.repeat(64))).toThrow(/hex/);
		expect(() => parseEncryptionKey('0'.repeat(64))).toThrow(/placeholder/);
		expect(() => parseEncryptionKey(`deadbeef${'1'.repeat(56)}`)).toThrow(/placeholder/);
		expect(parseEncryptionKey(KEY)).toHaveLength(32);
	});

	it('builds a ring from the current key and comma-separated previous keys', () => {
		expect(parseKeyRing(KEY)).toEqual({ current: KEY, previous: [] });
		expect(parseKeyRing(KEY, ` ${OTHER_KEY} , ${THIRD_KEY},`)).toEqual({
			current: KEY,
			previous: [OTHER_KEY, THIRD_KEY],
		});
		expect(() => parseKeyRing(KEY, '0'.repeat(64))).toThrow(/placeholder/);
		expect(() => parseKeyRing(KEY, KEY.toUpperCase())).toThrow(/repeats a key/);
		expect(() => parseKeyRing(undefined, OTHER_KEY)).toThrow(EncryptionError);
		expect(tryParseKeyRing(undefined)).toBeNull();
		expect(tryParseKeyRing(KEY, 'short')).toBeNull();
	});

	it('openSecret answers none / ready / undecryptable instead of throwing', async () => {
		const stored = await encryptAesGcm('tvly-example', RING, HERE);
		await expect(openSecret(null, RING, HERE)).resolves.toEqual({ plaintext: null, status: 'none', stale: false });
		await expect(openSecret(stored, RING, HERE)).resolves.toEqual({
			plaintext: 'tvly-example',
			status: 'ready',
			stale: false,
		});
		await expect(openSecret(stored, ROTATED, HERE)).resolves.toEqual({
			plaintext: 'tvly-example',
			status: 'ready',
			stale: true,
		});
		await expect(openSecret(stored, OTHER_RING, HERE)).resolves.toEqual({
			plaintext: null,
			status: 'undecryptable',
			stale: false,
		});
		await expect(openSecret(stored, null, HERE)).resolves.toEqual({
			plaintext: null,
			status: 'undecryptable',
			stale: false,
		});
		await expect(openSecret('not-an-envelope', RING, HERE)).resolves.toEqual({
			plaintext: null,
			status: 'undecryptable',
			stale: false,
		});
	});
});

describe('re-seal', () => {
	it('re-seals only stale envelopes, onto the current key', async () => {
		const fresh = await encryptAesGcm('a', ROTATED, HERE);
		await expect(resealEnvelope(fresh, ROTATED, HERE)).resolves.toBeNull();

		const old = await encryptAesGcm('b', RING, HERE);
		const moved = await resealEnvelope(old, ROTATED, HERE);
		expect(moved?.split(':')[1]).toBe(await keyIdOf(OTHER_KEY));
		await expect(openEnvelope(moved as string, OTHER_RING, HERE)).resolves.toEqual({ plaintext: 'b', stale: false });

		const fromLegacy = await resealEnvelope(LEGACY_VECTOR, ROTATED, HERE);
		await expect(decryptAesGcm(fromLegacy as string, OTHER_RING, HERE)).resolves.toBe(LEGACY_PLAINTEXT);
	});

	it.each(Object.entries(EXACT_SECRETS))('keeps every byte through a rotation and back: %s', async (_, secret) => {
		const bytes = Buffer.from(secret).toString('hex');
		const rotatedBack = parseKeyRing(KEY, OTHER_KEY);
		for (const stored of [await encryptAesGcm(secret, RING, HERE), sealedBeforeTheRing(Buffer.from(secret))]) {
			const moved = (await resealEnvelope(stored, ROTATED, HERE)) as string;
			expect(sealedBytes(moved, OTHER_KEY, HERE)).toBe(bytes);
			await expect(decryptAesGcm(moved, OTHER_RING, OTHER_ROW)).rejects.toMatchObject({ kind: 'decrypt_failed' });

			const returned = (await resealEnvelope(moved, rotatedBack, HERE)) as string;
			expect(sealedBytes(returned, KEY, HERE)).toBe(bytes);
			await expect(decryptAesGcm(returned, RING, HERE)).resolves.toBe(secret);
		}
	});

	it('moves bytes that are no text without changing them', async () => {
		const moved = (await resealEnvelope(sealedBeforeTheRing(NOT_UTF_8), ROTATED, HERE)) as string;
		expect(sealedBytes(moved, OTHER_KEY, HERE)).toBe(Buffer.from(NOT_UTF_8).toString('hex'));
	});

	it('binds an unbound envelope to the record it is stored in', async () => {
		const bound = (await resealEnvelope(UNBOUND_VECTOR, RING, HERE)) as string;
		await expect(openEnvelope(bound, RING, HERE)).resolves.toEqual({ plaintext: UNBOUND_PLAINTEXT, stale: false });
		await expect(decryptAesGcm(bound, RING, OTHER_ROW)).rejects.toMatchObject({ kind: 'decrypt_failed' });
	});

	it('keeps the record across a key rotation and never moves an envelope that belongs elsewhere', async () => {
		const stored = await encryptAesGcm('secret', RING, HERE);
		const rotated = (await resealEnvelope(stored, ROTATED, HERE)) as string;
		await expect(decryptAesGcm(rotated, OTHER_RING, OTHER_ROW)).rejects.toMatchObject({ kind: 'decrypt_failed' });

		const swap = vi.fn(async () => true);
		const copied = [{ key: 'google', location: OTHER_ROW, envelope: stored }];
		await expect(resealEnvelopes(copied, ROTATED, swap)).resolves.toEqual({ resealed: 0, unreadable: 1 });
		expect(swap).not.toHaveBeenCalled();
	});

	it('swaps stale rows, skips current ones, counts unreadable ones and honours a lost race', async () => {
		const rows = [
			{ key: 'stale', location: HERE, envelope: await encryptAesGcm('s', RING, HERE) },
			{ key: 'current', location: HERE, envelope: await encryptAesGcm('c', ROTATED, HERE) },
			{ key: 'orphan', location: HERE, envelope: await encryptAesGcm('o', parseKeyRing(THIRD_KEY), HERE) },
			{ key: 'raced', location: HERE, envelope: LEGACY_VECTOR },
		];
		const swaps: string[] = [];
		const outcome = await resealEnvelopes(rows, ROTATED, async (key, from, to) => {
			expect(from).toBe(rows.find((r) => r.key === key)?.envelope);
			await expect(decryptAesGcm(to, OTHER_RING, HERE)).resolves.toBeTypeOf('string');
			swaps.push(key);
			return key !== 'raced';
		});
		expect(swaps).toEqual(['stale', 'raced']);
		expect(outcome).toEqual({ resealed: 1, unreadable: 1 });
	});
});
