import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALGORITHM_USES, type AlgorithmUse } from './algorithm-inventory.ts';
import { algorithmMentions } from './algorithm-mentions.ts';

const ROOT = process.cwd();
const SCANNED_FOLDERS = ['src', 'mcp', 'services', 'crates'];
const SCANNED_FILES = ['vite.config.ts', 'package.json'];
const CODE_FILE = /\.(?:ts|js|mjs|svelte|rs|toml)$/;
const NOT_SHIPPED = /\.(?:test|fixtures?)\.ts$|\/test-signer\.ts$|\.bundle\.js$|(?:^|\/)(?:node_modules|dist|target)\//;
const NOT_A_USE = ['src/lib/paraglide/', 'src/lib/server/cryptography/', 'src/lib/server/test/'];
/** Pages that explain an algorithm to a reader: it must be on the list, the page need not be. */
const EXPLAINING = 'src/routes/[[locale=locale]]/(public)/showcases/';

const uses: readonly (readonly [string, AlgorithmUse])[] = Object.entries(ALGORITHM_USES);

interface SourceFile {
	readonly path: string;
	readonly source: string;
}

function shippedSources(): SourceFile[] {
	const inFolders = SCANNED_FOLDERS.flatMap((folder) =>
		(readdirSync(join(ROOT, folder), { recursive: true }) as string[]).map((path) => `${folder}/${path}`),
	).filter(
		(path) => CODE_FILE.test(path) && !NOT_SHIPPED.test(path) && !NOT_A_USE.some((prefix) => path.startsWith(prefix)),
	);
	return [...inFolders, ...SCANNED_FILES].map((path) => ({ path, source: readFileSync(join(ROOT, path), 'utf8') }));
}

const isAt = (path: string, place: string) => (place.endsWith('/') ? path.startsWith(place) : path === place);

function unlistedAlgorithms(files: readonly SourceFile[], list = uses): string[] {
	return files.flatMap(({ path, source }) => {
		const { known, unrecognized } = algorithmMentions(source);
		const isListed = (algorithm: string) =>
			list.some(
				([, use]) =>
					(use.algorithms as readonly string[]).includes(algorithm) &&
					(path.startsWith(EXPLAINING) || use.places.some((place) => isAt(path, place))),
			);
		return [...[...known].filter((algorithm) => !isListed(algorithm)), ...unrecognized].map(
			(algorithm) => `${path} names ${algorithm}`,
		);
	});
}

function missingPlaces(list = uses): string[] {
	return list.flatMap(([id, { places }]) =>
		places
			.filter((place) => {
				const path = join(ROOT, place);
				return !existsSync(path) || statSync(path).isDirectory() !== place.endsWith('/');
			})
			.map((place) => `${id}: ${place}`),
	);
}

/** Only v10r's own choices: what a library or provider picks is not written in the code. */
function silentPlaces(files: readonly SourceFile[], list = uses): string[] {
	return list
		.filter(([, { chosenBy }]) => chosenBy === 'v10r')
		.flatMap(([id, { places, algorithms }]) =>
			places
				.filter(
					(place) =>
						!files.some(
							({ path, source }) =>
								isAt(path, place) && algorithms.some((algorithm) => algorithmMentions(source).known.has(algorithm)),
						),
				)
				.map((place) => `${id}: ${place}`),
		);
}

/** Better Auth 1.7 signs with Ed25519 unless `jwks.keyPairConfig` names another algorithm. */
function accessTokenAlgorithms(signInSources: readonly SourceFile[]): string[] {
	const configured = signInSources.flatMap(({ source }) =>
		[...source.matchAll(/keyPairConfig:\s*\{[^}]*\balg:\s*'[^']+'/g)].map(([match]) => match),
	);
	return configured.length === 0
		? ['EdDSA (Ed25519)']
		: configured.flatMap((config) => [...algorithmMentions(config).known]);
}

const files = shippedSources();
const listed = (use: Partial<AlgorithmUse>): readonly (readonly [string, AlgorithmUse])[] => [
	['planted', { ...ALGORITHM_USES['secret-comparison'], ...use }],
];

describe('algorithm inventory', () => {
	it('lists every algorithm the code names, with the file that names it', () => {
		expect(files.length).toBeGreaterThan(1000);
		expect(files.filter(({ source }) => algorithmMentions(source).known.size > 0).length).toBeGreaterThan(40);
		expect(
			unlistedAlgorithms(files),
			'Add the file to a use in algorithm-inventory.ts, or add a use with its owner and way out.',
		).toEqual([]);
	});

	it('names only places that exist', () => {
		expect(missingPlaces()).toEqual([]);
	});

	it('names no place that stopped using v10r’s own choice', () => {
		expect(silentPlaces(files)).toEqual([]);
	});

	it('states the algorithm the code signs access tokens with', () => {
		const signIn = files.filter(({ path }) => path.startsWith('src/lib/server/auth/'));
		expect(signIn.some(({ source }) => /\bjwt\(/.test(source))).toBe(true);
		expect(accessTokenAlgorithms(signIn)).toEqual([...ALGORITHM_USES['access-tokens'].algorithms]);
	});

	it('covers every group, and leaves the algorithm open only where it is unknown', () => {
		expect(new Set(uses.map(([, { group }]) => group))).toEqual(
			new Set([
				'key-exchange',
				'certificates',
				'tokens',
				'passkeys',
				'one-time-codes',
				'web-push',
				'stored-secrets',
				'internal-signatures',
				'provider-signatures',
				'hashes',
			]),
		);
		for (const [id, { algorithms, status }] of uses) expect(algorithms.length === 0, id).toBe(status === 'unknown');
	});
});

describe('the gate itself', () => {
	const planted = (source: string, path = 'src/lib/server/planted.ts') => unlistedAlgorithms([{ path, source }]);

	it.each([
		["createHash('md5')", 'MD5'],
		["createCipheriv('aes-256-cbc', key, iv)", 'AES'],
		["jwt({ jwks: { keyPairConfig: { alg: 'ES512' } } })", 'ES512 (P-521)'],
		["crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-512' }, false, ['sign'])", 'HMAC-SHA-512'],
		["import { hash } from 'bcrypt';", 'bcrypt'],
		['type Mac = Hmac<Sha256>;', 'HMAC-SHA-256'],
		["createHash('whirlpool')", 'whirlpool'],
	])('fails on %s', (source, algorithm) => {
		expect(planted(source)).toEqual([`src/lib/server/planted.ts names ${algorithm}`]);
	});

	it('reads a configured access token algorithm instead of the default', () => {
		const source = "jwt({ jwks: { keyPairConfig: { alg: 'ES512' } } })";
		expect(accessTokenAlgorithms([{ path: 'src/lib/server/auth/index.ts', source }])).toEqual(['ES512 (P-521)']);
	});

	it('fails when a listed algorithm appears in a new file', () => {
		expect(planted("createHash('sha256')")).toEqual(['src/lib/server/planted.ts names SHA-256']);
	});

	it('asks an explaining page only for a listed algorithm', () => {
		expect(planted("const text = 'SHA-256 and MD5';", `${EXPLAINING}planted/+page.svelte`)).toEqual([
			`${EXPLAINING}planted/+page.svelte names MD5`,
		]);
	});

	it('reads code and not comments, and does not take a glob for one', () => {
		expect(planted("/** md5 */\n// md5\nconst glob = 'src/**';\nconst other = 'docs/**/*.md';")).toEqual([]);
		expect(planted("const glob = 'src/**';\ncreateHash('md5');\nconst other = 'docs/**/*.md';")).toHaveLength(1);
	});

	it('fails when a listed place is gone, or is a folder listed as a file', () => {
		const places = ['src/lib/server/gone.ts', 'src/lib/server/security', 'src/lib/server/security/'];
		expect(missingPlaces(listed({ places }))).toEqual([
			'planted: src/lib/server/gone.ts',
			'planted: src/lib/server/security',
		]);
	});

	it('fails when a listed file no longer names the algorithm', () => {
		const places = ['src/lib/server/security/secret-compare.ts', 'src/lib/server/security/csrf.ts'];
		expect(silentPlaces(files, listed({ places }))).toEqual(['planted: src/lib/server/security/csrf.ts']);
	});
});
