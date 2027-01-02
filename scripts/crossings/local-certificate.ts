import { generateKeyPairSync, type KeyObject, sign } from 'node:crypto';

export interface LocalCertificate {
	key: string;
	cert: string;
}

const ECDSA_WITH_SHA256 = '2a8648ce3d040302';
const ORGANIZATION = '55040a';
const SUBJECT_ALTERNATIVE_NAME = '551d11';
const DNS_NAME_TAG = 0x82;

export function createLocalCertificate(organization: string): LocalCertificate {
	const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
	const signed = certificateBody(organization, publicKey);
	const certificate = sequence(
		signed,
		signatureAlgorithm(),
		bitString(sign('sha256', signed, { key: privateKey, dsaEncoding: 'der' })),
	);
	return {
		key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
		cert: `-----BEGIN CERTIFICATE-----\n${certificate.toString('base64')}\n-----END CERTIFICATE-----\n`,
	};
}

function certificateBody(organization: string, publicKey: KeyObject): Buffer {
	const name = sequence(
		encode(0x31, sequence(objectIdentifier(ORGANIZATION), encode(0x0c, Buffer.from(organization)))),
	);
	const alternativeNames = sequence(encode(DNS_NAME_TAG, Buffer.from('localhost')));
	const extensions = encode(
		0xa3,
		sequence(sequence(objectIdentifier(SUBJECT_ALTERNATIVE_NAME), encode(0x04, alternativeNames))),
	);
	return sequence(
		encode(0xa0, integer(2)),
		integer(1),
		signatureAlgorithm(),
		name,
		sequence(utcTime(-1), utcTime(1)),
		name,
		publicKey.export({ type: 'spki', format: 'der' }),
		extensions,
	);
}

function encode(tag: number, content: Buffer): Buffer {
	const length =
		content.length < 0x80 ? [content.length] : [0x82, Math.floor(content.length / 0x100), content.length % 0x100];
	return Buffer.concat([Buffer.from([tag, ...length]), content]);
}

const sequence = (...parts: Buffer[]) => encode(0x30, Buffer.concat(parts));
const integer = (value: number) => encode(0x02, Buffer.from([value]));
const bitString = (bytes: Buffer) => encode(0x03, Buffer.concat([Buffer.from([0]), bytes]));
const objectIdentifier = (hex: string) => encode(0x06, Buffer.from(hex, 'hex'));
const signatureAlgorithm = () => sequence(objectIdentifier(ECDSA_WITH_SHA256));

function utcTime(daysFromNow: number): Buffer {
	const digits = new Date(Date.now() + daysFromNow * 86_400_000).toISOString().replace(/\D/g, '');
	return encode(0x17, Buffer.from(`${digits.slice(2, 14)}Z`));
}
