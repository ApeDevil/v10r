/**
 * What the function bundles of the last build hold, and which import brought a module in.
 *
 *   bun run build && node --experimental-strip-types scripts/cost/function-bundles.ts
 *   node --experimental-strip-types scripts/cost/function-bundles.ts --why ai --why messages.js
 *
 * Sizes are bytes on disk, the unit of `MAX_FUNCTION_BUNDLE_BYTES`; the deflated figure is each file
 * compressed alone, a stand-in for the stored archive and not a billing reading. `--why` prints, per
 * bundle, the shortest import chain from the function's handler. Offline: it reads the build only.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join, normalize, relative, resolve } from 'node:path';
import { deflateRawSync } from 'node:zlib';

const HANDLER = '.svelte-kit/vercel-tmp/index.js';
const LISTED_OWNERS = 30;
const IMPORT =
	/(?:^|\n)\s*(?:import|export)\b[^;'"\n]*?from\s*["']([^"']+)["']|(?:^|\n)\s*import\s*["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']\s*\)/g;

export interface BundledFile {
	path: string;
	bytes: number;
	deflatedBytes: number;
}

export interface FunctionBundle {
	name: string;
	directory: string;
	files: BundledFile[];
}

const deployedFunctions = (directory: string): string[] =>
	readdirSync(directory, { withFileTypes: true })
		.filter((entry) => entry.isDirectory())
		.flatMap((entry) => {
			const path = join(directory, entry.name);
			return entry.name.endsWith('.func') ? [path] : deployedFunctions(path);
		});

const filesUnder = (directory: string): string[] =>
	readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
		const path = join(directory, entry.name);
		if (entry.isDirectory()) return filesUnder(path);
		return entry.isFile() ? [path] : [];
	});

export function readFunctionBundles(outputDir: string): FunctionBundle[] {
	const root = join(outputDir, 'functions');
	return deployedFunctions(root)
		.map((directory) => ({
			name: relative(root, directory),
			directory,
			files: filesUnder(directory).map((path) => ({
				path: relative(directory, path),
				bytes: statSync(path).size,
				deflatedBytes: deflateRawSync(readFileSync(path), { level: 1 }).length,
			})),
		}))
		.sort((a, b) => bundleBytes(b) - bundleBytes(a));
}

export const bundleBytes = (bundle: FunctionBundle) => bundle.files.reduce((sum, file) => sum + file.bytes, 0);

export const ownerOf = (path: string) =>
	path.match(/.*node_modules\/((?:@[^/]+\/)?[^/]+)\//)?.[1] ?? path.split('/').slice(0, 3).join('/');

export interface OwnerShare {
	owner: string;
	bytesPerBundle: number[];
	deflatedBytes: number;
}

export function ownerShares(bundles: readonly FunctionBundle[]): OwnerShare[] {
	const shares = new Map<string, OwnerShare>();
	for (const [index, bundle] of bundles.entries())
		for (const file of bundle.files) {
			const owner = ownerOf(file.path);
			const share = shares.get(owner) ?? { owner, bytesPerBundle: bundles.map(() => 0), deflatedBytes: 0 };
			share.bytesPerBundle[index] += file.bytes;
			share.deflatedBytes += file.deflatedBytes;
			shares.set(owner, share);
		}
	const total = (share: OwnerShare) => share.bytesPerBundle.reduce((sum, bytes) => sum + bytes, 0);
	return [...shares.values()].sort((a, b) => total(b) - total(a));
}

const packageOf = (specifier: string) =>
	specifier
		.split('/')
		.slice(0, specifier.startsWith('@') ? 2 : 1)
		.join('/');

function importsOf(file: string): { target: string; dynamic: boolean }[] {
	return [...readFileSync(file, 'utf8').matchAll(IMPORT)].map((match) => {
		const specifier = match[1] ?? match[2] ?? match[3];
		return {
			target: specifier.startsWith('.') ? normalize(join(dirname(file), specifier)) : packageOf(specifier),
			dynamic: match[3] !== undefined,
		};
	});
}

/** Shortest chain through the server output to a package or a chunk; imports inside packages are not followed. */
export function importChain(bundleDirectory: string, wanted: string): string[] | null {
	const handler = join(bundleDirectory, HANDLER);
	const chains = new Map<string, string[]>([[handler, [basename(handler)]]]);
	for (const [file, chain] of chains) {
		if (file === wanted || basename(file) === wanted) return chain;
		if (!file.startsWith(bundleDirectory) || !file.endsWith('.js') || !existsSync(file)) continue;
		for (const { target, dynamic } of importsOf(file))
			if (!chains.has(target))
				chains.set(target, [
					...chain,
					`${target.startsWith('/') ? basename(target) : target}${dynamic ? ' (dynamic)' : ''}`,
				]);
	}
	return null;
}

export function explainModule(bundle: FunctionBundle, wanted: string): string {
	const chain = importChain(bundle.directory, wanted);
	if (chain) return chain.join(' > ');
	const present = bundle.files.some(({ path }) => ownerOf(path) === wanted || basename(path) === wanted);
	return present ? 'in the bundle, imported only from inside another package' : 'not in this bundle';
}

const megabytes = (bytes: number) => (bytes / 1e6).toFixed(2).padStart(7);

export function formatBundles(bundles: readonly FunctionBundle[]): string {
	const total = bundles.reduce((sum, bundle) => sum + bundleBytes(bundle), 0);
	const deflated = bundles.flatMap((bundle) => bundle.files).reduce((sum, file) => sum + file.deflatedBytes, 0);
	return [
		`${bundles.length} function bundles: ${total} bytes, ${deflated} deflated`,
		...bundles.map((bundle) => `${megabytes(bundleBytes(bundle))} MB  ${bundle.files.length} files  ${bundle.name}`),
		'',
		`MB per bundle, in the order above, then deflated over all; the ${LISTED_OWNERS} largest`,
		...ownerShares(bundles)
			.slice(0, LISTED_OWNERS)
			.map(
				(share) => `${share.bytesPerBundle.map(megabytes).join('')}  ${megabytes(share.deflatedBytes)}  ${share.owner}`,
			),
	].join('\n');
}

if (import.meta.main) {
	const outputDir = resolve('.vercel/output');
	const wanted = process.argv.flatMap((argument, index, all) => (all[index - 1] === '--why' ? [argument] : []));
	const bundles = readFunctionBundles(outputDir);
	if (wanted.length === 0) console.log(formatBundles(bundles));
	for (const module of wanted)
		for (const bundle of bundles) console.log(`${module} in ${bundle.name}: ${explainModule(bundle, module)}`);
}
