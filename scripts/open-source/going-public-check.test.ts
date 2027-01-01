import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkGoingPublic, LARGE_FILE_BYTES } from './going-public-check.ts';
import { EXCEPTIONS_FILE } from './going-public-exceptions.ts';
import { describeFinding } from './going-public-finding.ts';
import { type LookUpVisibility, lookUpAnonymously } from './repository-links.ts';

const checkouts: string[] = [];

function checkoutWith(files: Record<string, string | Uint8Array>, { licensed = true } = {}): string {
	const checkout = mkdtempSync(join(tmpdir(), 'going-public-'));
	checkouts.push(checkout);
	const git = (...args: string[]) => execFileSync('git', ['-C', checkout, ...args], { stdio: 'ignore' });
	git('init');
	for (const [path, content] of Object.entries({ ...(licensed ? { LICENSE: 'Free for all.\n' } : {}), ...files })) {
		mkdirSync(dirname(join(checkout, path)), { recursive: true });
		writeFileSync(join(checkout, path), content);
	}
	git('add', '--all', '--force');
	return checkout;
}

const onlyPublicAnswers: LookUpVisibility = async () => 'public';
const check = (checkout: string, lookUp = onlyPublicAnswers) => checkGoingPublic(checkout, { lookUp });
const openFindings = async (checkout: string, lookUp = onlyPublicAnswers) =>
	(await check(checkout, lookUp)).open.map(({ kind, path, line }) => [kind, path, line]);
const describeOpen = async (checkout: string) => (await check(checkout)).open.map(describeFinding).join('\n');

const GITHUB_TOKEN = `ghp_${'wWPw5k4aXcaT4fNP0UcnZwJUVFk6LO0pINUx'}`;
const PRIVATE_KEY = [
	`-----BEGIN ${'RSA PRIVATE KEY-----'}`,
	'MIIEpAIBAAKCAQEA'.repeat(8),
	`-----END ${'RSA PRIVATE KEY-----'}`,
].join('\n');
const DATABASE_ADDRESS = `postgres://${'bob'}:${'s3cretPw99'}@db.host.io:5432/app`;
const SERVICE_TOKEN = ['q7Rt2', 'Lx9Vb4', 'Kd8Ws3Np'].join('');
const WIFI_PASSWORD = ['blue', 'Kettle42'].join('');
const HOME = `/home/${'mara'}/boards`;
const MAILBOX = ['mara.lind', 'mailhost.org'].join('@');
const DEVICE_ADDRESS = ['24', '6F', '28', 'AB', 'CD', '12'].join(':');

afterEach(() => {
	vi.unstubAllGlobals();
	for (const checkout of checkouts.splice(0)) rmSync(checkout, { recursive: true, force: true });
});

describe('going public check', () => {
	it('passes a clean checkout', async () => {
		const report = await check(
			checkoutWith({
				'README.md': [
					'Write to hello@example.com or 12345+mara@users.noreply.github.com.',
					'Clone git@github.com:maker/keyboard.git, then open /home/<you>/keyboard or /Users/you/keyboard.',
					'Documentation address 00:00:5E:00:53:01, logo@2x.png.',
				].join('\n'),
				'.env.example': 'API_TOKEN=your-token-goes-here-0123456789\nDB_PASSWORD=\n',
				'src/main.ts': 'const password = process.env.DB_PASSWORD;\nconst token = createToken(session1234567890);\n',
				'logo.png': new Uint8Array([0x89, 0x50, 0, 0, 1]),
			}),
		);
		expect(report).toEqual({ filesRead: 5, open: [], acceptedCount: 0, outdated: [] });
	});

	it.each([
		['a provider token', `one\nconst key = '${GITHUB_TOKEN}';`, 'secret', 2],
		['a database address with its password', `url: ${DATABASE_ADDRESS}`, 'secret', 1],
		['a named token no provider rule knows', `SERVICE_TOKEN=${SERVICE_TOKEN}`, 'secret', 1],
		['a token inside an address', `see https://api.host.io/v1?token=${SERVICE_TOKEN}`, 'secret', 1],
		['a firmware password', `#define WIFI_PASSWORD "${WIFI_PASSWORD}"`, 'secret', 1],
		['a private key', `\n\n${PRIVATE_KEY}`, 'private-key', 3],
		['a Linux home path', `out = ${HOME}`, 'home-path', 1],
		['a Mac home path', `out = /Users/${'mara'}/boards`, 'home-path', 1],
		['a Windows home path', `"C:\\\\Users\\\\${'mara'}\\\\boards"`, 'home-path', 1],
		['a mailbox', `by ${MAILBOX}`, 'email-address', 1],
		['a device address', `\nleft half ${DEVICE_ADDRESS}`, 'device-address', 2],
		['a device address with dashes', DEVICE_ADDRESS.replaceAll(':', '-'), 'device-address', 1],
		['a device address as bytes', 'uint8_t peerMac[] = {0x24, 0x6F, 0x28, 0xAB, 0xCD, 0x12};', 'device-address', 1],
	])('finds %s by file and line without showing it', async (_, content, kind, line) => {
		const checkout = checkoutWith({ 'src/planted.txt': content });
		expect(await openFindings(checkout)).toEqual([[kind, 'src/planted.txt', line]]);
		expect(await describeOpen(checkout)).toMatch(new RegExp(`^src/planted\\.txt:${line} {2}${kind} {2}[\\w-]+$`));
	});

	it('ignores comments that switch the secret scanner off', async () => {
		const checkout = checkoutWith({ 'a.js': `// secretlint-disable\nconst key = '${GITHUB_TOKEN}';\n` });
		expect(await openFindings(checkout)).toEqual([['secret', 'a.js', 2]]);
	});

	it('reads UTF-16 text and looks for home paths inside binary files', async () => {
		const checkout = checkoutWith({
			'notes.txt': Buffer.from(`\uFEFF${MAILBOX}`, 'utf16le'),
			'firmware.bin': Buffer.concat([Buffer.from([0, 1, 2]), Buffer.from(`${HOME}/main.c`)]),
		});
		expect(await openFindings(checkout)).toEqual([
			['home-path', 'firmware.bin', null],
			['email-address', 'notes.txt', 1],
		]);
	});

	it('finds environment and key files by name, also when an ignore rule names them', async () => {
		const checkout = checkoutWith({
			'.gitignore': '.env\n',
			'.env': 'MODE=dev\n',
			'web/.env.production': 'MODE=live\n',
			'.env.example': 'MODE=\n',
			'keys/id_ed25519': 'x\n',
			'signing.p12': 'x\n',
		});
		expect(await openFindings(checkout)).toEqual([
			['environment-file', '.env', null],
			['private-key', 'keys/id_ed25519', null],
			['private-key', 'signing.p12', null],
			['environment-file', 'web/.env.production', null],
		]);
	});

	it('finds links to repositories the public cannot open and links nobody could check', async () => {
		const asked: string[] = [];
		const lookUp: LookUpVisibility = async (repository) => {
			asked.push(repository);
			if (repository.endsWith('/hidden')) return 'not-public';
			return repository.endsWith('/unreachable') ? 'unknown' : 'public';
		};
		const checkout = checkoutWith({
			'README.md': [
				'https://github.com/maker/open/blob/main/README.md and https://docs.github.com/en/actions',
				'git@github.com:maker/hidden.git',
				'https://raw.githubusercontent.com/maker/hidden/main/a.txt.',
				'https://gitlab.com/group/team/hidden/-/issues/1',
				'https://codeberg.org/maker/unreachable',
			].join('\n'),
		});
		expect(await openFindings(checkout, lookUp)).toEqual(
			[2, 3, 4, 5].map((line) => ['private-repository', 'README.md', line]),
		);
		expect(asked.sort()).toEqual([
			'codeberg.org/maker/unreachable',
			'github.com/maker/hidden',
			'github.com/maker/open',
			'gitlab.com/group/team/hidden',
		]);
	});

	it.each([
		[200, 'https://github.com/maker/open', 'public'],
		[404, 'https://github.com/maker/hidden', 'not-public'],
		[200, 'https://gitlab.com/users/sign_in', 'not-public'],
		[429, 'https://github.com/maker/open', 'unknown'],
	])('reads answer %i from %s as %s', async (status, url, visibility) => {
		const fetchAnswer = vi.fn(async () => ({ status, ok: status < 300, url }));
		vi.stubGlobal('fetch', fetchAnswer);
		expect(await lookUpAnonymously('github.com/maker/open')).toBe(visibility);
		expect(fetchAnswer).toHaveBeenCalledWith(
			'https://github.com/maker/open',
			expect.not.objectContaining({ headers: expect.anything() }),
		);
	});

	it('treats an unreachable host as unchecked', async () => {
		vi.stubGlobal('fetch', async () => Promise.reject(new Error('offline')));
		expect(await lookUpAnonymously('github.com/maker/open')).toBe('unknown');
	});

	it('finds files without a licence when the project has none', async () => {
		const checkout = checkoutWith(
			{
				'bare.c': 'int main;\n',
				'tagged.c': `// ${'SPDX-License-Identifier'}: MIT\n`,
				'board.png': new Uint8Array([0, 1]),
				'board.png.license': 'MIT\n',
				'vendor/LICENSE': 'MIT\n',
				'vendor/deep/lib.c': 'int lib;\n',
			},
			{ licensed: false },
		);
		expect(await openFindings(checkout)).toEqual([['missing-licence', 'bare.c', null]]);
	});

	it('asks for a licence per file once the project declares licences per file', async () => {
		const checkout = checkoutWith({
			'REUSE.toml': [
				'version = 1',
				'[[annotations]]',
				'path = ["hardware/**", "*.md"]',
				'"SPDX-License-Identifier" = "CERN-OHL-S-2.0"',
				'[[annotations]]',
				'path = "firmware/**"',
				'"SPDX-FileCopyrightText" = "2027 Maker"',
			].join('\n'),
			'README.md': 'Hi\n',
			'hardware/left/board.txt': 'board\n',
			'firmware/main.c': 'int main;\n',
			'docs/guide.md': 'Guide\n',
		});
		expect(await openFindings(checkout)).toEqual([
			['missing-licence', 'docs/guide.md', null],
			['missing-licence', 'firmware/main.c', null],
		]);
	});

	it('finds unusually large files', async () => {
		const checkout = checkoutWith({
			'at-limit.bin': new Uint8Array(LARGE_FILE_BYTES),
			'render.bin': new Uint8Array(LARGE_FILE_BYTES + 1),
		});
		expect(await openFindings(checkout)).toEqual([['large-file', 'render.bin', null]]);
	});

	it('reports what it could not read instead of passing it, and reads where links point', async () => {
		const checkout = checkoutWith({ 'gone.txt': 'x\n' });
		rmSync(join(checkout, 'gone.txt'));
		symlinkSync(`${HOME}/shared`, join(checkout, 'shared'));
		expect(await openFindings(checkout)).toEqual([
			['unread', 'gone.txt', null],
			['home-path', 'shared', 1],
		]);
	});

	it('reads a long line without a break in reasonable time', async () => {
		const checkout = checkoutWith({ 'bundle.js': `${'aB3_'.repeat(250_000)}\n${MAILBOX}\n` });
		expect(await openFindings(checkout)).toEqual([['email-address', 'bundle.js', 2]]);
	});

	it('refuses a folder inside a checkout', async () => {
		const checkout = checkoutWith({ 'src/a.txt': 'x\n' });
		await expect(check(join(checkout, 'src'))).rejects.toThrow(/top folder/);
	});

	it('changes nothing in the checkout', async () => {
		const checkout = checkoutWith({ 'a.txt': MAILBOX });
		const state = () =>
			readdirSync(checkout, { recursive: true, encoding: 'utf-8' })
				.sort()
				.map((path) => [path, statSync(join(checkout, path)).mtimeMs]);
		const before = state();
		await check(checkout);
		expect(state()).toEqual(before);
	});
});

describe('going public exceptions', () => {
	const reason = 'the maintainer wants to be reached here';
	const accepting = (findings: number) =>
		JSON.stringify({ accepted: [{ kind: 'email-address', path: 'docs/*.md', findings, reason }] });

	it('accepts exactly the findings it names', async () => {
		const report = await check(
			checkoutWith({ [EXCEPTIONS_FILE]: accepting(1), 'docs/contact.md': MAILBOX, 'src/a.md': MAILBOX }),
		);
		expect(report.open.map(({ path }) => path)).toEqual(['src/a.md']);
		expect(report).toMatchObject({ acceptedCount: 1, outdated: [] });
	});

	it.each([2, 3])('accepts nothing when the number of findings is not %i', async (expected) => {
		const report = await check(checkoutWith({ [EXCEPTIONS_FILE]: accepting(expected), 'docs/contact.md': MAILBOX }));
		expect(report.open).toHaveLength(1);
		expect(report.outdated).toEqual([`email-address in docs/*.md: accepts ${expected}, found 1`]);
	});

	it("knows the project's own address before the repository is public", async () => {
		const publicRepositories = [{ repository: 'github.com/Maker/Keyboard', reason: 'this repository, public last' }];
		const checkout = checkoutWith({
			[EXCEPTIONS_FILE]: JSON.stringify({ publicRepositories }),
			'README.md': 'https://github.com/maker/keyboard\nhttps://github.com/maker/keyboard-notes\n',
		});
		expect(await openFindings(checkout, async () => 'not-public')).toEqual([['private-repository', 'README.md', 2]]);
	});

	it.each([
		['a missing reason', { accepted: [{ kind: 'secret', path: 'a', findings: 1 }] }],
		['an empty reason', { accepted: [{ kind: 'secret', path: 'a', findings: 1, reason: ' ' }] }],
		['an unknown kind', { accepted: [{ kind: 'anything', path: 'a', findings: 1, reason }] }],
		['an unknown field', { ignored: ['**'] }],
	])('refuses %s', async (_, exceptions) => {
		await expect(check(checkoutWith({ [EXCEPTIONS_FILE]: JSON.stringify(exceptions) }))).rejects.toThrow();
	});
});

describe('open-source:check command', () => {
	const run = (...args: string[]) =>
		spawnSync('bun', [resolve(import.meta.dirname, 'run.ts'), ...args], { encoding: 'utf-8' });

	it('answers 0 for clean, 1 for findings and 2 when it could not check', () => {
		const clean = run(checkoutWith({ 'a.txt': 'hello\n' }));
		expect([clean.status, clean.stdout]).toEqual([0, '2 files checked, 0 findings, 0 accepted by exception\n']);

		const planted = run(checkoutWith({ 'a.txt': `token = '${GITHUB_TOKEN}'\n${MAILBOX}\n` }));
		expect([planted.status, planted.stdout.split('\n').slice(0, 2)]).toEqual([
			1,
			['a.txt:1  secret  GITHUB_TOKEN', 'a.txt:2  email-address  personal-mailbox'],
		]);
		expect(planted.stdout + planted.stderr).not.toContain(GITHUB_TOKEN);

		expect(run().status).toBe(2);
		expect(run(join(tmpdir(), 'no-such-checkout')).status).toBe(2);
	}, 30_000);
});
