/** Everything here calls the browser's own Web Cryptography. Nothing is calculated by this file. */
type Bytes = Uint8Array<ArrayBuffer>;

export interface SealedMessage {
	nonce: Bytes;
	bytes: Bytes;
}

const SEALING = { name: 'AES-GCM', length: 256 };
const SIGNING = { name: 'ECDSA', namedCurve: 'P-384', hash: 'SHA-384' };

export async function createExchangePair() {
	const pair = (await crypto.subtle.generateKey({ name: 'X25519' }, true, ['deriveBits'])) as CryptoKeyPair;
	return { secret: pair.privateKey, open: new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)) };
}

/** The last 32 bytes of the PKCS #8 form are the secret value itself. */
export async function exposeSecret(secret: CryptoKey): Promise<Bytes> {
	return new Uint8Array(await crypto.subtle.exportKey('pkcs8', secret)).slice(-32);
}

export async function agreeOnKey(ownSecret: CryptoKey, othersOpenValue: Bytes): Promise<CryptoKey> {
	const open = await crypto.subtle.importKey('raw', othersOpenValue, { name: 'X25519' }, false, []);
	const shared = await crypto.subtle.deriveBits({ name: 'X25519', public: open }, ownSecret, 256);
	const material = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey']);
	const derivation = {
		name: 'HKDF',
		hash: 'SHA-256',
		salt: new Uint8Array(),
		info: new TextEncoder().encode('crossings showcase'),
	};
	return crypto.subtle.deriveKey(derivation, material, SEALING, true, ['encrypt', 'decrypt']);
}

export async function exposeKey(key: CryptoKey): Promise<Bytes> {
	return new Uint8Array(await crypto.subtle.exportKey('raw', key));
}

export async function sealText(key: CryptoKey, text: string): Promise<SealedMessage> {
	const nonce = crypto.getRandomValues(new Uint8Array(12));
	const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, new TextEncoder().encode(text));
	return { nonce, bytes: new Uint8Array(sealed) };
}

/** Returns `null` when the key does not fit or a byte was changed. */
export async function unsealText(key: CryptoKey, { nonce, bytes }: SealedMessage): Promise<string | null> {
	try {
		return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, bytes));
	} catch (refusal) {
		if (refusal instanceof DOMException && refusal.name === 'OperationError') return null;
		throw refusal;
	}
}

export async function createSigner() {
	const pair = await crypto.subtle.generateKey(SIGNING, false, ['sign', 'verify']);
	return {
		sign: async (bytes: Bytes): Promise<Bytes> =>
			new Uint8Array(await crypto.subtle.sign(SIGNING, pair.privateKey, bytes)),
		verifies: (signature: Bytes, bytes: Bytes): Promise<boolean> =>
			crypto.subtle.verify(SIGNING, pair.publicKey, signature, bytes),
	};
}

export type Signer = Awaited<ReturnType<typeof createSigner>>;
