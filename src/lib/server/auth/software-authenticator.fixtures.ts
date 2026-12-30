import { createHash, generateKeyPairSync, type KeyObject, randomBytes, sign } from 'node:crypto';
import { isoCBOR } from '@simplewebauthn/server/helpers';

const b64url = (bytes: Uint8Array | Buffer) => Buffer.from(bytes).toString('base64url');
const sha256 = (data: Uint8Array | string) => createHash('sha256').update(data).digest();

/** A passkey holder made of code: real WebAuthn responses (ES256, "none" attestation), no browser. */
export interface SoftwareAuthenticator {
	credentialId: Buffer;
	privateKey: KeyObject;
	cose: Uint8Array;
	signCount: number;
	userHandle: string | null;
}

export function newSoftwareAuthenticator(): SoftwareAuthenticator {
	const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
	const jwk = publicKey.export({ format: 'jwk' });
	const cose = isoCBOR.encode(
		new Map<number, number | Uint8Array>([
			[1, 2],
			[3, -7],
			[-1, 1],
			[-2, Buffer.from(jwk.x as string, 'base64url')],
			[-3, Buffer.from(jwk.y as string, 'base64url')],
		]),
	);
	return { credentialId: randomBytes(16), privateKey, cose, signCount: 0, userHandle: null };
}

function clientData(type: string, challenge: string, origin: string): Buffer {
	return Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
}

export function registrationResponse(
	authenticator: SoftwareAuthenticator,
	options: { challenge: string; user: { id: string } },
	rpId: string,
	origin: string,
	userVerified = true,
) {
	authenticator.userHandle = options.user.id;
	const idLength = Buffer.alloc(2);
	idLength.writeUInt16BE(authenticator.credentialId.length);
	const authData = Buffer.concat([
		sha256(rpId),
		Buffer.from([userVerified ? 0x45 : 0x41]),
		Buffer.alloc(4),
		Buffer.alloc(16),
		idLength,
		authenticator.credentialId,
		Buffer.from(authenticator.cose),
	]);
	const attestationObject = isoCBOR.encode(
		new Map<string, unknown>([
			['fmt', 'none'],
			['attStmt', new Map()],
			['authData', new Uint8Array(authData)],
		]) as never,
	);
	return {
		id: b64url(authenticator.credentialId),
		rawId: b64url(authenticator.credentialId),
		type: 'public-key' as const,
		response: {
			clientDataJSON: b64url(clientData('webauthn.create', options.challenge, origin)),
			attestationObject: b64url(attestationObject),
			transports: ['hybrid' as const, 'internal' as const],
		},
		clientExtensionResults: {},
		authenticatorAttachment: 'cross-platform' as const,
	};
}

export function assertionResponse(
	authenticator: SoftwareAuthenticator,
	challenge: string,
	rpId: string,
	origin: string,
	userVerified = true,
) {
	authenticator.signCount += 1;
	const counter = Buffer.alloc(4);
	counter.writeUInt32BE(authenticator.signCount);
	const authData = Buffer.concat([sha256(rpId), Buffer.from([userVerified ? 0x05 : 0x01]), counter]);
	const clientDataJSON = clientData('webauthn.get', challenge, origin);
	const signature = sign('sha256', Buffer.concat([authData, sha256(clientDataJSON)]), authenticator.privateKey);
	return {
		id: b64url(authenticator.credentialId),
		rawId: b64url(authenticator.credentialId),
		type: 'public-key' as const,
		response: {
			clientDataJSON: b64url(clientDataJSON),
			authenticatorData: b64url(authData),
			signature: b64url(signature),
			userHandle: authenticator.userHandle ?? undefined,
		},
		clientExtensionResults: {},
		authenticatorAttachment: 'cross-platform' as const,
	};
}
