import { describe, expect, test } from 'bun:test';
import { keyFingerprint, parseAllowedSigners, type TrustedSigner, verifySshSignature } from './signature.ts';
import { createTestSigner } from './test-signer.ts';

const SSH_KEYGEN_KEY = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIFc2mmPjvZvFfAnQscvpS67lECNXbwtE5Zvii4EfmJeF';
const SSH_KEYGEN_FINGERPRINT = 'SHA256:udyyu5LFDrIUveN2aWUoWRRiQSfBjLSXFqs0CuEYs88';
const SSH_KEYGEN_MESSAGE = Buffer.from('hello\n');
const SSH_KEYGEN_SHA512 = `-----BEGIN SSH SIGNATURE-----
U1NIU0lHAAAAAQAAADMAAAALc3NoLWVkMjU1MTkAAAAgVzaaY+O9m8V8CdCxy+lLruUQI1
dvC0Tlm+KLgR+Yl4UAAAATdjEwci1wYXR0ZXJucy1sb2NhbAAAAAAAAAAGc2hhNTEyAAAA
UwAAAAtzc2gtZWQyNTUxOQAAAEDGwDgJ7lPV5eU721X/FJyOMEOu6SS0dW6sBwixgdo+q3
hX1cEw0pi1VlrQRL54vxO2HnQwlrSDKOnhEvnD7HUM
-----END SSH SIGNATURE-----
`;
const SSH_KEYGEN_SHA256 = `-----BEGIN SSH SIGNATURE-----
U1NIU0lHAAAAAQAAADMAAAALc3NoLWVkMjU1MTkAAAAgVzaaY+O9m8V8CdCxy+lLruUQI1
dvC0Tlm+KLgR+Yl4UAAAATdjEwci1wYXR0ZXJucy1sb2NhbAAAAAAAAAAGc2hhMjU2AAAA
UwAAAAtzc2gtZWQyNTUxOQAAAEDhYOmufeP/s7PC3h8wu1K6a18x1/BLD+R/wjMCTiLgnj
rGVA2aXtd04vUgYU4U/xSCf8p+rbkSCF2V930PMIcG
-----END SSH SIGNATURE-----
`;

function signersOf(text: string): TrustedSigner[] {
	const parsed = parseAllowedSigners(text);
	if (!parsed.ok) throw new Error(parsed.reason);
	return parsed.signers;
}

describe('signatures made by ssh-keygen -Y sign -n v10r-patterns-local', () => {
	const trusted = signersOf(`release@test ${SSH_KEYGEN_KEY}\n`);

	test('verify with sha512 and sha256, and report the ssh-keygen fingerprint', () => {
		expect(trusted[0].fingerprint).toBe(SSH_KEYGEN_FINGERPRINT);
		for (const armored of [SSH_KEYGEN_SHA512, SSH_KEYGEN_SHA256]) {
			expect(verifySshSignature(SSH_KEYGEN_MESSAGE, armored, trusted)).toMatchObject({ ok: true });
		}
	});

	test('refuse a changed message', () => {
		expect(verifySshSignature(Buffer.from('hellp\n'), SSH_KEYGEN_SHA512, trusted)).toMatchObject({
			ok: false,
			reason: expect.stringContaining('does not match'),
		});
	});

	test('refuse a signer that is not trusted', () => {
		const other = signersOf(createTestSigner().allowedSigners('other@test'));
		expect(verifySshSignature(SSH_KEYGEN_MESSAGE, SSH_KEYGEN_SHA512, other)).toMatchObject({
			ok: false,
			reason: `signer ${SSH_KEYGEN_FINGERPRINT} is not trusted`,
		});
	});

	test('refuse a corrupted signature', () => {
		const corrupted = SSH_KEYGEN_SHA512.replace('hX1cEw0pi1', 'hX1cEw0pi2');
		expect(verifySshSignature(SSH_KEYGEN_MESSAGE, corrupted, trusted)).toMatchObject({ ok: false });
		expect(verifySshSignature(SSH_KEYGEN_MESSAGE, 'not a signature', trusted)).toMatchObject({ ok: false });
	});
});

describe('trusted signer files', () => {
	test('accept namespaces that include the release namespace and refuse other options', () => {
		expect(parseAllowedSigners(`a namespaces="git,v10r-patterns-local" ${SSH_KEYGEN_KEY}`)).toMatchObject({ ok: true });
		expect(parseAllowedSigners(`a namespaces="git" ${SSH_KEYGEN_KEY}`)).toMatchObject({ ok: false });
		expect(parseAllowedSigners(`a cert-authority ${SSH_KEYGEN_KEY}`)).toMatchObject({ ok: false });
		expect(parseAllowedSigners('a ssh-rsa AAAAB3NzaC1yc2E=')).toMatchObject({ ok: false });
		expect(parseAllowedSigners('# nothing\n')).toMatchObject({ ok: false });
	});

	test('fingerprints follow ssh-keygen -l', () => {
		const blob = Buffer.from(SSH_KEYGEN_KEY.split(' ')[1], 'base64');
		expect(keyFingerprint(blob)).toBe(SSH_KEYGEN_FINGERPRINT);
	});
});

describe('the test signer', () => {
	test('produces signatures in the ssh-keygen format, bound to their namespace', () => {
		const signer = createTestSigner();
		const trusted = signersOf(signer.allowedSigners('test@test'));
		expect(verifySshSignature(Buffer.from('m'), signer.signArmored('m'), trusted)).toMatchObject({ ok: true });
		expect(verifySshSignature(Buffer.from('m'), signer.signArmored('m', 'git'), trusted)).toMatchObject({
			ok: false,
			reason: expect.stringContaining('namespace "git"'),
		});
	});
});
