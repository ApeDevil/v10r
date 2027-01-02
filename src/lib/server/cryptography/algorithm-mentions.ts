interface AlgorithmSpelling {
	readonly algorithm: string;
	readonly written: RegExp;
}

/** A longer name stands before the shorter one it contains: each match is taken out of the text. */
const SPELLINGS: readonly AlgorithmSpelling[] = [
	{ algorithm: 'X25519MLKEM768', written: /x25519_?ml-?kem-?768/gi },
	{ algorithm: 'ML-KEM', written: /\bml-?kem-?\d*/gi },
	{ algorithm: 'ML-DSA', written: /\bml-?dsa-?\d*/gi },
	{ algorithm: 'SLH-DSA', written: /\bslh-?dsa/gi },
	{ algorithm: 'PBKDF2-SHA-256', written: /pbkdf2\/sha-?256/gi },
	{ algorithm: 'PBKDF2-SHA-256', written: /algorithms\/pbkdf2/gi },
	{ algorithm: 'PBKDF2', written: /\bpbkdf2(?:sync)?\b/gi },
	{ algorithm: 'HKDF', written: /\bhkdf(?:sync)?\b/gi },
	{ algorithm: 'scrypt', written: /\bscrypt(?:sync)?\b/gi },
	{ algorithm: 'Argon2', written: /\bargon2(?:id|i|d)?\b/gi },
	{ algorithm: 'bcrypt', written: /\bbcrypt(?:js)?\b/gi },
	{ algorithm: 'HMAC-SHA-1', written: /\bhmac['"`,:<(\s]{0,4}(?:hash:\s*['"])?-?sha-?1\b/gi },
	{ algorithm: 'HMAC-SHA-256', written: /\b(?:create)?hmac['"`,:<(\s]{0,4}(?:hash:\s*['"])?-?sha-?256/gi },
	{ algorithm: 'HMAC-SHA-512', written: /\b(?:create)?hmac['"`,:<(\s]{0,4}(?:hash:\s*['"])?-?sha-?512/gi },
	{ algorithm: 'HMAC-SHA-256', written: /\bHS256\b/g },
	{ algorithm: 'HMAC-SHA-384', written: /\bHS384\b/g },
	{ algorithm: 'HMAC-SHA-512', written: /\bHS512\b/g },
	{ algorithm: 'EdDSA (Ed25519)', written: /\beddsa\b|ed25519/gi },
	{ algorithm: 'Ed448', written: /\bed448\b/gi },
	{ algorithm: 'ES256 (P-256)', written: /\bES256\b/g },
	{ algorithm: 'ES384 (P-384)', written: /\bES384\b|\bp-?384\b/gi },
	{ algorithm: 'ES512 (P-521)', written: /\bES512\b/g },
	{ algorithm: 'RS256 (RSA)', written: /\bRS256\b|\bRSASSA-PKCS1-v1_5\b/g },
	{ algorithm: 'RSA', written: /\b(?:RS|PS)(?:256|384|512)\b|\bRSA-(?:OAEP|PSS)\b|['"]rsa(?:-pss)?['"]/g },
	{ algorithm: 'X25519', written: /\bx25519/gi },
	{ algorithm: 'ECDH (P-256)', written: /\becdhe?\b/gi },
	{ algorithm: 'AES-GCM', written: /\baes-?(?:128|192|256)?-?gcm\b|\bA(?:128|192|256)GCM\b/gi },
	{ algorithm: 'AES', written: /\baes-?(?:128|192|256)?-(?:cbc|ctr|ecb|kw|siv|ccm)\b|\bA\d{3}CBC-HS\d{3}\b/gi },
	{ algorithm: 'XChaCha20-Poly1305', written: /\bxchacha20-?(?:poly1305)?/gi },
	{ algorithm: 'ChaCha20-Poly1305', written: /\bchacha20-?(?:poly1305)?/gi },
	{ algorithm: 'DES', written: /\b(?:3des|des-ede3?|des-cbc)/gi },
	{ algorithm: 'RC4', written: /\brc4\b/gi },
	{ algorithm: 'SHA-256', written: /sha-?256/gi },
	{ algorithm: 'SHA-384', written: /sha-?384/gi },
	{ algorithm: 'SHA-512', written: /sha-?512/gi },
	{ algorithm: 'SHA-3', written: /\bsha3-?\d*|\bkeccak/gi },
	{ algorithm: 'SHA-1', written: /\bsha-?1\b/gi },
	{ algorithm: 'BLAKE', written: /\bblake[23][bs]?/gi },
	{ algorithm: 'MD5', written: /\bmd5\b/gi },
	{ algorithm: 'FNV-1a', written: /\bfnv(?:-?1a?)?\b/gi },
	{ algorithm: 'CRC-32', written: /\bcrc-?32c?/gi },
];

const NAMED_IN_A_CALL =
	/(?:createHash|createHmac|createCipheriv|createDecipheriv|createSign|createVerify|createECDH|generateKeyPair|generateKeyPairSync|subtle\.digest)\(\s*(['"`])([^'"`$]+)\1|\balg:\s*(['"`])([^'"`$]+)\3/g;

/** What a call names instead of an algorithm: a family whose curve or hash stands beside it. */
const FAMILY_NAMES = new Set(['ec']);

/**
 * Without comments and the paths of our own modules. A comment opens at a line's start or after a
 * space or bracket, so a glob such as `src/**` is none.
 */
function codeOf(source: string): string {
	return source
		.replace(/(\bfrom\s+|\bimport\(?\s*)(['"])(?:\.|#)[^'"\n]*\2/g, '$1')
		.replace(/(^|[\s({[,;>])\/\*[\s\S]*?\*\//g, '$1')
		.replace(/(^|\s)\/\/[^\n]*/g, '$1')
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/^\s*#[^\n]*/gm, '');
}

export interface AlgorithmMentions {
	readonly known: ReadonlySet<string>;
	/** Named in a cryptographic call, and no spelling above reads it. */
	readonly unrecognized: ReadonlySet<string>;
}

function knownAlgorithmsIn(text: string): Set<string> {
	const known = new Set<string>();
	let rest = text;
	for (const { algorithm, written } of SPELLINGS) {
		const without = rest.replace(written, ' ');
		if (without !== rest) known.add(algorithm);
		rest = without;
	}
	return known;
}

export function algorithmMentions(source: string): AlgorithmMentions {
	const code = codeOf(source);
	const named = [...code.matchAll(NAMED_IN_A_CALL)].map((match) => match[2] ?? match[4]);
	return {
		known: knownAlgorithmsIn(code),
		unrecognized: new Set(named.filter((name) => !FAMILY_NAMES.has(name) && knownAlgorithmsIn(`'${name}'`).size === 0)),
	};
}
