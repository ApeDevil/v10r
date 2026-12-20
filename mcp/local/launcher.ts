import { copyFileSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { INTEGRITY_FILE, type PackageVerdict, verifyPackage } from './integrity.ts';

type VerifiedPackage = Extract<PackageVerdict, { ok: true }>;

const STORE_FORMAT = 'v10r-patterns-local/store@1';
const KEPT_RELEASES = 3;
const USAGE = `v10r-patterns-local — offline v10r pattern MCP server (stdio)

  launcher.mjs                         serve the current release on stdio (what an MCP client runs)
  launcher.mjs install <dir> --expect <sha256>
                                       verify an unpacked release against its trusted integrity digest and make it current
  launcher.mjs verify <dir> --expect <sha256>
                                       verify an unpacked release without installing it
  launcher.mjs rollback                make the previous known-good release current
  launcher.mjs status                  list installed releases and whether each still verifies

  --home <dir>                         release store (default: $V10R_PATTERNS_HOME or ~/.v10r-patterns)`;

interface InstalledRelease {
	id: string;
	version: string;
	integrity: string;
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
	const path = join(home, 'state.json');
	writeFileSync(`${path}.tmp`, `${JSON.stringify(store, null, '\t')}\n`);
	renameSync(`${path}.tmp`, path);
}

function releaseDir(home: string, id: string): string {
	return join(home, 'releases', id);
}

function verifyInstalled(home: string, release: InstalledRelease): PackageVerdict {
	return verifyPackage(releaseDir(home, release.id), release.integrity);
}

function trustedDigest(args: string[]): string {
	const expected = option(args, '--expect');
	if (!expected || !/^[0-9a-fA-F]{64}$/.test(expected)) {
		throw new LauncherError('--expect <sha256> is required: the integrity digest published with the release.');
	}
	return expected.toLowerCase();
}

function verifySource(args: string[]): { dir: string; verdict: VerifiedPackage } {
	const dir = args[1];
	if (!dir || dir.startsWith('--')) throw new LauncherError('Name the unpacked release directory.');
	const verdict = verifyPackage(resolve(dir), trustedDigest(args));
	if (!verdict.ok) throw new LauncherError(`Refused ${dir}: ${verdict.reason}.`);
	return { dir: resolve(dir), verdict };
}

function install(args: string[]): string {
	const home = storeHome(args);
	const { dir, verdict } = verifySource(args);
	const release: InstalledRelease = {
		id: `${verdict.integrity.version}-${verdict.digest.slice(0, 12)}`,
		version: verdict.integrity.version,
		integrity: verdict.digest,
	};
	const target = releaseDir(home, release.id);
	const staging = `${target}.staging`;
	rmSync(staging, { recursive: true, force: true });
	mkdirSync(staging, { recursive: true });
	for (const name of [INTEGRITY_FILE, ...verdict.integrity.files.map((file) => file.path)]) {
		copyFileSync(join(dir, name), join(staging, name));
	}
	const copied = verifyPackage(staging, release.integrity);
	if (!copied.ok) throw new LauncherError(`The copy did not verify: ${copied.reason}.`);
	rmSync(target, { recursive: true, force: true });
	renameSync(staging, target);
	copyFileSync(join(target, 'launcher.mjs'), join(home, 'launcher.mjs.tmp'));
	renameSync(join(home, 'launcher.mjs.tmp'), join(home, 'launcher.mjs'));
	const previous = readStore(home)?.releases.filter((entry) => entry.id !== release.id) ?? [];
	const kept = [...previous, release].slice(-KEPT_RELEASES);
	for (const dropped of previous.filter((entry) => !kept.includes(entry))) {
		rmSync(releaseDir(home, dropped.id), { recursive: true, force: true });
	}
	writeStore(home, { format: STORE_FORMAT, current: release.id, releases: kept });
	return `Installed ${release.id} (snapshot ${verdict.integrity.snapshot.registryDigest}) in ${home}.\nRegister: node ${join(home, 'launcher.mjs')}`;
}

function verify(args: string[]): string {
	const { verdict } = verifySource(args);
	return `Verified ${verdict.integrity.name} ${verdict.integrity.version} (snapshot ${verdict.integrity.snapshot.registryDigest}, ${verdict.integrity.snapshot.tools.length} tools).`;
}

function requireStore(home: string): ReleaseStore {
	const store = readStore(home);
	if (!store || store.releases.length === 0) {
		throw new LauncherError(`No release installed in ${home}. Run: launcher.mjs install <dir> --expect <sha256>`);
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
	return store.releases
		.map((entry) => {
			const verdict = verifyInstalled(home, entry);
			const mark = entry.id === store.current ? '*' : ' ';
			return `${mark} ${entry.id}  ${verdict.ok ? 'verified' : `REFUSED: ${verdict.reason}`}`;
		})
		.reverse()
		.join('\n');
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
	throw new LauncherError('No installed release verifies. Reinstall a release with install --expect.');
}

async function main(args: string[]): Promise<void> {
	const command = args[0] && !args[0].startsWith('--') ? args[0] : 'serve';
	if (command === 'serve') return serve(args);
	const commands: Record<string, (argv: string[]) => string> = { install, verify, rollback, status };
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
