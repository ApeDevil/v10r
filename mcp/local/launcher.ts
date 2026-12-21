import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { contentDigest, INTEGRITY_FILE, type PackageVerdict, verifyPackage } from './integrity.ts';
import {
	parseAllowedSigners,
	SIGNATURE_FILE,
	SIGNATURE_NAMESPACE,
	type TrustedSigner,
	verifySshSignature,
} from './signature.ts';

type VerifiedPackage = Extract<PackageVerdict, { ok: true }>;

const STORE_FORMAT = 'v10r-patterns-local/store@1';
const KEPT_RELEASES = 3;
const TRUSTED_SIGNERS = 'allowed_signers';
const USAGE = `v10r-patterns-local — offline v10r pattern MCP server (stdio)

  launcher.mjs                         serve the current release on stdio (what an MCP client runs)
  launcher.mjs trust <allowed_signers> --fingerprint <SHA256:…> [--fingerprint …]
                                       trust the release signer(s) in the file, each confirmed by a fingerprint
                                       obtained independently of the download
  launcher.mjs install <dir> [--signature <file>] [--expect <sha256>]
                                       verify an unpacked release's signature (default <dir>/${SIGNATURE_FILE}) by a
                                       trusted signer and every file against its manifest, then make it current;
                                       an older version than the current one is refused (use rollback)
  launcher.mjs verify <dir> [--signature <file>] [--expect <sha256>]
                                       the same checks without installing
  launcher.mjs rollback                make the previous known-good release current
  launcher.mjs status                  list the trusted signers and installed releases, and whether each still verifies

  --home <dir>                         release store (default: $V10R_PATTERNS_HOME or ~/.v10r-patterns)`;

interface InstalledRelease {
	id: string;
	version: string;
	integrity: string;
	signer: string;
}

interface ReleaseStore {
	format: typeof STORE_FORMAT;
	current: string;
	releases: InstalledRelease[];
}

class LauncherError extends Error {}

function option(args: string[], name: string): string | undefined {
	const index = args.indexOf(name);
	return index === -1 ? undefined : args[index + 1];
}

function options(args: string[], name: string): string[] {
	return args.flatMap((arg, index) => (arg === name && args[index + 1] ? [args[index + 1]] : []));
}

function writeAtomically(path: string, content: string): void {
	writeFileSync(`${path}.tmp`, content);
	renameSync(`${path}.tmp`, path);
}

function versionParts(version: string): number[] {
	if (!/^\d+\.\d+\.\d+$/.test(version)) throw new LauncherError(`Version ${version} is not major.minor.patch.`);
	return version.split('.').map(Number);
}

function compareVersions(left: string, right: string): number {
	const [a, b] = [versionParts(left), versionParts(right)];
	return a.map((part, index) => part - b[index]).find((difference) => difference !== 0) ?? 0;
}

function storeHome(args: string[]): string {
	return resolve(option(args, '--home') ?? process.env.V10R_PATTERNS_HOME ?? join(homedir(), '.v10r-patterns'));
}

function readStore(home: string): ReleaseStore | null {
	try {
		const parsed = JSON.parse(readFileSync(join(home, 'state.json'), 'utf8')) as ReleaseStore;
		return parsed.format === STORE_FORMAT && Array.isArray(parsed.releases) ? parsed : null;
	} catch {
		return null;
	}
}

function writeStore(home: string, store: ReleaseStore): void {
	writeAtomically(join(home, 'state.json'), `${JSON.stringify(store, null, '\t')}\n`);
}

function trustedSigners(home: string): TrustedSigner[] {
	const path = join(home, TRUSTED_SIGNERS);
	if (!existsSync(path)) {
		throw new LauncherError(
			`No trusted signer in ${home}. Run: launcher.mjs trust <allowed_signers> --fingerprint <SHA256:…>`,
		);
	}
	const parsed = parseAllowedSigners(readFileSync(path, 'utf8'));
	if (!parsed.ok) throw new LauncherError(`${path} is unreadable: ${parsed.reason}.`);
	return parsed.signers;
}

function trust(args: string[]): string {
	const home = storeHome(args);
	const file = args[1];
	if (!file || file.startsWith('--')) throw new LauncherError('Name the allowed_signers file to trust.');
	const confirmed = options(args, '--fingerprint');
	if (confirmed.length === 0) {
		throw new LauncherError(
			'--fingerprint <SHA256:…> is required for every key: take it from a source other than the download.',
		);
	}
	const text = readFileSync(resolve(file), 'utf8');
	const parsed = parseAllowedSigners(text);
	if (!parsed.ok) throw new LauncherError(`Refused ${file}: ${parsed.reason}.`);
	const inFile = new Set(parsed.signers.map((signer) => signer.fingerprint));
	const unconfirmed = [...inFile].filter((fingerprint) => !confirmed.includes(fingerprint));
	const absent = confirmed.filter((fingerprint) => !inFile.has(fingerprint));
	if (unconfirmed.length > 0 || absent.length > 0) {
		throw new LauncherError(
			`Refused ${file}: ${[
				...unconfirmed.map((fingerprint) => `${fingerprint} is in the file but not confirmed`),
				...absent.map((fingerprint) => `${fingerprint} is not in the file`),
			].join('; ')}.`,
		);
	}
	mkdirSync(home, { recursive: true });
	writeAtomically(join(home, TRUSTED_SIGNERS), text.endsWith('\n') ? text : `${text}\n`);
	return parsed.signers
		.map(
			(signer) =>
				`Trusted ${signer.principals.join(',')} ${signer.fingerprint} for ${SIGNATURE_NAMESPACE} releases in ${home}.`,
		)
		.join('\n');
}

function releaseDir(home: string, id: string): string {
	return join(home, 'releases', id);
}

function verifyInstalled(home: string, release: InstalledRelease): PackageVerdict {
	return verifyPackage(releaseDir(home, release.id), release.integrity);
}

interface VerifiedSource {
	dir: string;
	verdict: VerifiedPackage;
	signer: TrustedSigner;
	signature: string;
}

function verifySource(args: string[]): VerifiedSource {
	const named = args[1];
	if (!named || named.startsWith('--')) throw new LauncherError('Name the unpacked release directory.');
	const dir = resolve(named);
	const signers = trustedSigners(storeHome(args));
	const expected = option(args, '--expect');
	if (expected !== undefined && !/^[0-9a-fA-F]{64}$/.test(expected)) {
		throw new LauncherError('--expect takes the 64-hex SHA-256 of integrity.json.');
	}
	const signaturePath = resolve(option(args, '--signature') ?? join(dir, SIGNATURE_FILE));
	if (!existsSync(signaturePath)) throw new LauncherError(`Refused ${named}: no signature at ${signaturePath}.`);
	if (!existsSync(join(dir, INTEGRITY_FILE)))
		throw new LauncherError(`Refused ${named}: ${INTEGRITY_FILE} is missing.`);
	const manifest = readFileSync(join(dir, INTEGRITY_FILE));
	const signature = readFileSync(signaturePath, 'utf8');
	const signed = verifySshSignature(manifest, signature, signers);
	if (!signed.ok) throw new LauncherError(`Refused ${named}: ${signed.reason}.`);
	const digest = contentDigest(manifest);
	if (expected !== undefined && expected.toLowerCase() !== digest) {
		throw new LauncherError(`Refused ${named}: ${INTEGRITY_FILE} digest ${digest} is not the expected ${expected}.`);
	}
	const verdict = verifyPackage(dir, digest);
	if (!verdict.ok) throw new LauncherError(`Refused ${named}: ${verdict.reason}.`);
	return { dir, verdict, signer: signed.signer, signature };
}

function admitVersion(store: ReleaseStore | null, release: InstalledRelease): void {
	const current = store?.releases.find((entry) => entry.id === store.current);
	const sameVersion = store?.releases.find((entry) => entry.version === release.version);
	if (sameVersion && sameVersion.integrity !== release.integrity) {
		throw new LauncherError(
			`Refused ${release.version}: a different release with that version is installed (${sameVersion.id}).`,
		);
	}
	if (current && compareVersions(release.version, current.version) < 0) {
		throw new LauncherError(
			`Refused ${release.version}: it is older than the current ${current.version}. Use rollback to return to an installed release.`,
		);
	}
}

function install(args: string[]): string {
	const home = storeHome(args);
	const { dir, verdict, signer, signature } = verifySource(args);
	const release: InstalledRelease = {
		id: `${verdict.integrity.version}-${verdict.digest.slice(0, 12)}`,
		version: verdict.integrity.version,
		integrity: verdict.digest,
		signer: signer.fingerprint,
	};
	const store = readStore(home);
	admitVersion(store, release);
	const target = releaseDir(home, release.id);
	const staging = `${target}.staging`;
	rmSync(staging, { recursive: true, force: true });
	mkdirSync(staging, { recursive: true });
	for (const name of [INTEGRITY_FILE, ...verdict.integrity.files.map((file) => file.path)]) {
		copyFileSync(join(dir, name), join(staging, name));
	}
	writeFileSync(join(staging, SIGNATURE_FILE), signature);
	const copied = verifyPackage(staging, release.integrity);
	if (!copied.ok) throw new LauncherError(`The copy did not verify: ${copied.reason}.`);
	rmSync(target, { recursive: true, force: true });
	renameSync(staging, target);
	copyFileSync(join(target, 'launcher.mjs'), join(home, 'launcher.mjs.tmp'));
	renameSync(join(home, 'launcher.mjs.tmp'), join(home, 'launcher.mjs'));
	const previous = store?.releases.filter((entry) => entry.id !== release.id) ?? [];
	const kept = [...previous, release].slice(-KEPT_RELEASES);
	for (const dropped of previous.filter((entry) => !kept.includes(entry))) {
		rmSync(releaseDir(home, dropped.id), { recursive: true, force: true });
	}
	writeStore(home, { format: STORE_FORMAT, current: release.id, releases: kept });
	return `Installed ${release.id} (snapshot ${verdict.integrity.snapshot.registryDigest}, signed by ${signer.fingerprint}) in ${home}.\nRegister: node ${join(home, 'launcher.mjs')}`;
}

function verify(args: string[]): string {
	const { verdict, signer } = verifySource(args);
	return `Verified ${verdict.integrity.name} ${verdict.integrity.version} (snapshot ${verdict.integrity.snapshot.registryDigest}, ${verdict.integrity.snapshot.tools.length} tools, signed by ${signer.fingerprint}, integrity ${verdict.digest}).`;
}

function requireStore(home: string): ReleaseStore {
	const store = readStore(home);
	if (!store || store.releases.length === 0) {
		throw new LauncherError(`No release installed in ${home}. Run: launcher.mjs install <dir>`);
	}
	return store;
}

function rollback(args: string[]): string {
	const home = storeHome(args);
	const store = requireStore(home);
	const position = store.releases.findIndex((entry) => entry.id === store.current);
	const earlier = store.releases.slice(0, Math.max(position, 0)).reverse();
	const target = earlier.find((entry) => verifyInstalled(home, entry).ok);
	if (!target) throw new LauncherError('No earlier release verifies; nothing to roll back to.');
	writeStore(home, { ...store, current: target.id });
	return `Current release is now ${target.id} (was ${store.current}).`;
}

function status(args: string[]): string {
	const home = storeHome(args);
	const store = requireStore(home);
	const signers = trustedSigners(home).map((signer) => `signer ${signer.principals.join(',')} ${signer.fingerprint}`);
	const releases = store.releases
		.map((entry) => {
			const verdict = verifyInstalled(home, entry);
			const mark = entry.id === store.current ? '*' : ' ';
			return `${mark} ${entry.id}  ${verdict.ok ? `verified, signed by ${entry.signer}` : `REFUSED: ${verdict.reason}`}`;
		})
		.reverse();
	return [...signers, ...releases].join('\n');
}

async function serve(args: string[]): Promise<void> {
	const home = storeHome(args);
	const store = requireStore(home);
	const current = store.releases.find((entry) => entry.id === store.current);
	const candidates = [...(current ? [current] : []), ...store.releases.filter((entry) => entry !== current).reverse()];
	for (const candidate of candidates) {
		const verdict = verifyInstalled(home, candidate);
		if (!verdict.ok) {
			console.error(`[v10r-patterns-local] refused ${candidate.id}: ${verdict.reason}`);
			continue;
		}
		if (candidate !== current) console.error(`[v10r-patterns-local] serving known-good ${candidate.id} instead`);
		await import(pathToFileURL(join(releaseDir(home, candidate.id), 'server.mjs')).href);
		return;
	}
	throw new LauncherError('No installed release verifies. Reinstall a signed release with install.');
}

async function main(args: string[]): Promise<void> {
	const command = args[0] && !args[0].startsWith('--') ? args[0] : 'serve';
	if (command === 'serve') return serve(args);
	const commands: Record<string, (argv: string[]) => string> = { trust, install, verify, rollback, status };
	const run = commands[command];
	if (!run) {
		console.log(USAGE);
		process.exitCode = command === 'help' || command === '--help' ? 0 : 2;
		return;
	}
	console.log(run(args));
}

main(process.argv.slice(2)).catch((error: unknown) => {
	console.error(`[v10r-patterns-local] ${error instanceof LauncherError ? error.message : String(error)}`);
	process.exitCode = 1;
});
