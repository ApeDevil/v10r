import { createHash, createPublicKey, verify } from 'node:crypto';

export const SIGNATURE_NAMESPACE = 'v10r-patterns-local';
export const SIGNATURE_FILE = 'integrity.json.sig';

const KEY_TYPE = 'ssh-ed25519';
const MAGIC = 'SSHSIG';
const ARMOR = /^-----BEGIN SSH SIGNATURE-----\r?\n([A-Za-z0-9+/=\r\n]+?)\r?\n?-----END SSH SIGNATURE-----\r?\n?$/;
const HASHES: Record<string, 'sha256' | 'sha512'> = { sha256: 'sha256', sha512: 'sha512' };

export interface TrustedSigner {
	principals: string[];
	fingerprint: string;
	key: Buffer;
}

export type SignersVerdict = { ok: true; signers: TrustedSigner[] } | { ok: false; reason: string };
export type SignatureVerdict = { ok: true; signer: TrustedSigner } | { ok: false; reason: string };

class Reader {
	private offset = 0;
	constructor(private readonly bytes: Buffer) {}

	raw(length: number): Buffer {
		if (this.offset + length > this.bytes.byteLength) throw new Error('truncated');
		const slice = this.bytes.subarray(this.offset, this.offset + length);
		this.offset += length;
		return slice;
	}

	string(): Buffer {
		return this.raw(this.raw(4).readUInt32BE(0));
	}

	text(): string {
		return this.string().toString('utf8');
	}

	done(): boolean {
		return this.offset === this.bytes.byteLength;
	}
}

function sshString(content: Buffer | string): Buffer {
	const body = typeof content === 'string' ? Buffer.from(content, 'utf8') : content;
	const length = Buffer.alloc(4);
	length.writeUInt32BE(body.byteLength, 0);
	return Buffer.concat([length, body]);
}

export function keyFingerprint(keyBlob: Buffer): string {
	return `SHA256:${createHash('sha256').update(keyBlob).digest('base64').replace(/=+$/, '')}`;
}

function ed25519Key(keyBlob: Buffer): Buffer | null {
	try {
		const reader = new Reader(keyBlob);
		if (reader.text() !== KEY_TYPE) return null;
		const key = reader.string();
		return key.byteLength === 32 && reader.done() ? key : null;
	} catch {
		return null;
	}
}

function namespacesAllow(options: string): boolean {
	const match = /^namespaces="([^"]*)"$/.exec(options);
	return match?.[1].split(',').includes(SIGNATURE_NAMESPACE) === true;
}

export function parseAllowedSigners(text: string): SignersVerdict {
	const signers: TrustedSigner[] = [];
	const lines = text.split(/\r?\n/).map((line) => line.trim());
	for (const [index, line] of lines.entries()) {
		if (line === '' || line.startsWith('#')) continue;
		const fields = line.split(/\s+/);
		const [principals, ...rest] = fields;
		if (rest[0] !== KEY_TYPE && !(rest.length > 1 && rest[1] === KEY_TYPE && namespacesAllow(rest[0]))) {
			return {
				ok: false,
				reason: `line ${index + 1}: only "principal ssh-ed25519 <key>" entries, optionally with namespaces="${SIGNATURE_NAMESPACE}", are accepted`,
			};
		}
		const encoded = rest[rest.indexOf(KEY_TYPE) + 1] ?? '';
		const blob = Buffer.from(encoded, 'base64');
		if (blob.toString('base64') !== encoded || ed25519Key(blob) === null) {
			return { ok: false, reason: `line ${index + 1}: the ssh-ed25519 key does not decode` };
		}
		signers.push({ principals: principals.split(','), fingerprint: keyFingerprint(blob), key: blob });
	}
	return signers.length > 0 ? { ok: true, signers } : { ok: false, reason: 'no signer entries' };
}

interface ParsedSignature {
	publicKey: Buffer;
	namespace: string;
	reserved: Buffer;
	hash: string;
	signature: Buffer;
}

function parseArmored(armored: string): ParsedSignature | null {
	const match = ARMOR.exec(armored);
	if (!match) return null;
	try {
		const reader = new Reader(Buffer.from(match[1].replace(/\s+/g, ''), 'base64'));
		if (reader.raw(6).toString('latin1') !== MAGIC || reader.raw(4).readUInt32BE(0) !== 1) return null;
		const parsed = {
			publicKey: reader.string(),
			namespace: reader.text(),
			reserved: reader.string(),
			hash: reader.text(),
			signature: reader.string(),
		};
		return reader.done() ? parsed : null;
	} catch {
		return null;
	}
}

function signatureBytes(signatureBlob: Buffer): Buffer | null {
	try {
		const reader = new Reader(signatureBlob);
		if (reader.text() !== KEY_TYPE) return null;
		const bytes = reader.string();
		return bytes.byteLength === 64 && reader.done() ? bytes : null;
	} catch {
		return null;
	}
}

export function signedData(message: Buffer, namespace: string, hash: 'sha256' | 'sha512'): Buffer {
	return Buffer.concat([
		Buffer.from(MAGIC, 'latin1'),
		sshString(namespace),
		sshString(''),
		sshString(hash),
		sshString(createHash(hash).update(message).digest()),
	]);
}

export function verifySshSignature(message: Buffer, armored: string, signers: TrustedSigner[]): SignatureVerdict {
	const parsed = parseArmored(armored);
	if (parsed === null) return { ok: false, reason: 'the signature is not an SSH signature' };
	if (parsed.namespace !== SIGNATURE_NAMESPACE) {
		return { ok: false, reason: `the signature is for namespace "${parsed.namespace}", not "${SIGNATURE_NAMESPACE}"` };
	}
	const hash = HASHES[parsed.hash];
	const key = ed25519Key(parsed.publicKey);
	const bytes = signatureBytes(parsed.signature);
	if (!hash || key === null || bytes === null || parsed.reserved.byteLength !== 0) {
		return { ok: false, reason: 'only ssh-ed25519 signatures with sha256 or sha512 are accepted' };
	}
	const signer = signers.find((candidate) => candidate.key.equals(parsed.publicKey));
	if (!signer) return { ok: false, reason: `signer ${keyFingerprint(parsed.publicKey)} is not trusted` };
	const publicKey = createPublicKey({
		key: { kty: 'OKP', crv: 'Ed25519', x: key.toString('base64url') },
		format: 'jwk',
	});
	return verify(null, signedData(message, parsed.namespace, hash), publicKey, bytes)
		? { ok: true, signer }
		: { ok: false, reason: `the signature by ${signer.fingerprint} does not match` };
}
