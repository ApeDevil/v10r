import { generateKeyPairSync, sign } from 'node:crypto';
import { SIGNATURE_NAMESPACE, signedData } from './signature.ts';

export interface TestSigner {
	allowedSigners: (principal: string) => string;
	signArmored: (message: Buffer | string, namespace?: string) => string;
}

function sshString(content: Buffer | string): Buffer {
	const body = typeof content === 'string' ? Buffer.from(content, 'utf8') : content;
	const length = Buffer.alloc(4);
	length.writeUInt32BE(body.byteLength, 0);
	return Buffer.concat([length, body]);
}

export function createTestSigner(): TestSigner {
	const { publicKey, privateKey } = generateKeyPairSync('ed25519');
	const raw = Buffer.from(publicKey.export({ format: 'jwk' }).x as string, 'base64url');
	const keyBlob = Buffer.concat([sshString('ssh-ed25519'), sshString(raw)]);
	return {
		allowedSigners: (principal) => `${principal} ssh-ed25519 ${keyBlob.toString('base64')}\n`,
		signArmored: (message, namespace = SIGNATURE_NAMESPACE) => {
			const bytes = sign(null, signedData(Buffer.from(message), namespace, 'sha512'), privateKey);
			const blob = Buffer.concat([
				Buffer.from('SSHSIG', 'latin1'),
				Buffer.from([0, 0, 0, 1]),
				sshString(keyBlob),
				sshString(namespace),
				sshString(''),
				sshString('sha512'),
				sshString(Buffer.concat([sshString('ssh-ed25519'), sshString(bytes)])),
			]);
			const lines = blob.toString('base64').match(/.{1,70}/g) ?? [];
			return `-----BEGIN SSH SIGNATURE-----\n${lines.join('\n')}\n-----END SSH SIGNATURE-----\n`;
		},
	};
}
