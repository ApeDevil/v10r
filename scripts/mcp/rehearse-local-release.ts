import { type SpawnSyncOptions, spawn, spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { INTEGRITY_FILE } from '../../mcp/local/integrity.ts';
import { SIGNATURE_FILE, SIGNATURE_NAMESPACE } from '../../mcp/local/signature.ts';
import { REPO_ROOT, sha256Hex } from './bundle-provenance.ts';

type Lane = 'package' | 'client';
interface Outcome {
	lane: Lane;
	check: string;
	ok: boolean;
	detail: string;
}

const PRINCIPAL = 'release@v10r-patterns-local.test';
const SERVER = 'v10r-patterns';
const outcomes: Outcome[] = [];
const args = process.argv.slice(2);
const flag = (name: string) => {
	const index = args.indexOf(name);
	return index === -1 ? undefined : args[index + 1];
};
const scratch = mkdtempSync(join(tmpdir(), 'v10r-release-rehearsal-'));
const offline = spawnSync('unshare', ['-rn', 'true']).status === 0;

function run(command: string, argv: string[], options: SpawnSyncOptions = {}) {
	const result = spawnSync(command, argv, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...options });
	return { code: result.status, out: String(result.stdout ?? ''), err: String(result.stderr ?? '') };
}

function offlineRun(command: string, argv: string[], options: SpawnSyncOptions = {}) {
	return offline ? run('unshare', ['-rn', command, ...argv], options) : run(command, argv, options);
}

function record(lane: Lane, check: string, ok: boolean, detail: string): boolean {
	outcomes.push({ lane, check, ok, detail: detail.trim().split('\n').at(-1) ?? '' });
	return ok;
}

function available(command: string | undefined): command is string {
	return command !== undefined && run(command, ['--version']).code === 0;
}

function keygen(name: string): { key: string; signers: string; fingerprint: string } {
	const key = join(scratch, 'keys', name);
	mkdirSync(join(scratch, 'keys'), { recursive: true });
	run('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', name, '-f', key], { stdio: ['ignore', 'pipe', 'pipe'] });
	const publicKey = readFileSync(`${key}.pub`, 'utf8').split(' ').slice(0, 2).join(' ');
	const signers = join(scratch, 'keys', `${name}.allowed_signers`);
	writeFileSync(signers, `${PRINCIPAL} ${publicKey}\n`);
	const fingerprint = run('ssh-keygen', ['-lf', `${key}.pub`]).out.split(' ')[1];
	return { key, signers, fingerprint };
}

function sshSign(key: string, file: string): string {
	rmSync(`${file}.sig`, { force: true });
	const signed = run('ssh-keygen', ['-Y', 'sign', '-f', key, '-n', SIGNATURE_NAMESPACE, file], {
		stdio: ['ignore', 'pipe', 'pipe'],
	});
	if (signed.code !== 0) throw new Error(`ssh-keygen -Y sign failed: ${signed.err}`);
	return `${file}.sig`;
}

function launcher(home: string, ...argv: string[]) {
	return run('node', [join(home, 'launcher.mjs'), ...argv, '--home', home]);
}

function unpackedCopy(source: string, name: string): string {
	const target = join(scratch, 'attempts', name);
	cpSync(source, target, { recursive: true });
	return target;
}

async function stdioSession(home: string): Promise<{ tools: string[]; answers: string[] }> {
	const node = ['node', join(home, 'launcher.mjs')];
	const child = spawn(offline ? 'unshare' : node[0], offline ? ['-rn', ...node] : node.slice(1), {
		env: { PATH: process.env.PATH ?? '', V10R_PATTERNS_HOME: home },
		cwd: scratch,
	});
	const pending = new Map<number, (answer: Record<string, unknown>) => void>();
	let buffer = '';
	let next = 0;
	child.stdout.on('data', (chunk) => {
		buffer += chunk;
		for (let end = buffer.indexOf('\n'); end >= 0; end = buffer.indexOf('\n')) {
			const line = buffer.slice(0, end);
			buffer = buffer.slice(end + 1);
			if (!line.trim()) continue;
			const answer = JSON.parse(line) as { id: number };
			pending.get(answer.id)?.(answer);
		}
	});
	const rpc = (method: string, params: unknown) =>
		new Promise<Record<string, unknown>>((answer) => {
			next += 1;
			pending.set(next, answer);
			child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: next, method, params })}\n`);
		});
	try {
		await rpc('initialize', {
			protocolVersion: '2025-11-25',
			capabilities: {},
			clientInfo: { name: 'rehearsal', version: '0' },
		});
		child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
		const listed = (await rpc('tools/list', {})) as { result: { tools: { name: string }[] } };
		const calls = [
			['search_patterns', { query: 'rate limiting' }],
			['get_pattern', { id: 'rate-limiting' }],
			['trace_capability', { capability: 'authentication' }],
		] as const;
		const answers: string[] = [];
		for (const [name, input] of calls) {
			const answer = (await rpc('tools/call', { name, arguments: input })) as {
				result?: { isError?: boolean; content?: { text: string }[] };
			};
			answers.push(answer.result && !answer.result.isError ? (answer.result.content?.[0]?.text ?? '') : '');
		}
		return { tools: listed.result.tools.map((tool) => tool.name), answers };
	} finally {
		child.kill();
	}
}

function claudeCode(command: string, home: string): void {
	const root = join(scratch, 'claude');
	const project = join(root, 'project');
	mkdirSync(project, { recursive: true });
	const env = { PATH: process.env.PATH ?? '', HOME: join(root, 'home'), CLAUDE_CONFIG_DIR: join(root, 'config') };
	const added = run(
		command,
		[
			'mcp',
			'add',
			'--scope',
			'user',
			'--transport',
			'stdio',
			SERVER,
			'-e',
			`V10R_PATTERNS_HOME=${home}`,
			'--',
			'node',
			join(home, 'launcher.mjs'),
		],
		{ env, cwd: project },
	);
	record(
		'client',
		'Claude Code: claude mcp add (isolated config, no credentials)',
		added.code === 0,
		added.out || added.err,
	);
	const configPath = join(env.CLAUDE_CONFIG_DIR, '.claude.json');
	const config = JSON.parse(readFileSync(configPath, 'utf8')) as { projects?: Record<string, object> };
	config.projects = { ...config.projects, [project]: { ...config.projects?.[project], hasTrustDialogAccepted: true } };
	writeFileSync(configPath, JSON.stringify(config));
	const listed = offlineRun(command, ['mcp', 'list'], { env, cwd: project, timeout: 120_000 });
	record(
		'client',
		'Claude Code: claude mcp list starts the launcher and connects',
		listed.out.includes(SERVER) && listed.out.includes('Connected'),
		listed.out || listed.err,
	);
}

async function codex(command: string, home: string): Promise<void> {
	const root = join(scratch, 'codex');
	const env = { PATH: process.env.PATH ?? '', HOME: join(root, 'home'), CODEX_HOME: join(root, 'codex-home') };
	mkdirSync(env.CODEX_HOME, { recursive: true });
	const added = run(
		command,
		['mcp', 'add', SERVER, '--env', `V10R_PATTERNS_HOME=${home}`, '--', 'node', join(home, 'launcher.mjs')],
		{
			env,
		},
	);
	record(
		'client',
		'Codex: codex mcp add (isolated CODEX_HOME, no credentials)',
		added.code === 0,
		added.out || added.err,
	);
	const child = spawn(offline ? 'unshare' : command, offline ? ['-rn', command, 'app-server'] : ['app-server'], {
		env,
	});
	const pending = new Map<number, (answer: Record<string, unknown>) => void>();
	let buffer = '';
	let next = 0;
	child.stdout.on('data', (chunk) => {
		buffer += chunk;
		for (let end = buffer.indexOf('\n'); end >= 0; end = buffer.indexOf('\n')) {
			const line = buffer.slice(0, end);
			buffer = buffer.slice(end + 1);
			if (!line.trim()) continue;
			const answer = JSON.parse(line) as { id?: number };
			if (answer.id !== undefined) pending.get(answer.id)?.(answer);
		}
	});
	const rpc = (method: string, params: unknown) =>
		new Promise<Record<string, unknown>>((answer) => {
			next += 1;
			pending.set(next, answer);
			child.stdin.write(`${JSON.stringify({ id: next, method, params })}\n`);
		});
	try {
		await rpc('initialize', { clientInfo: { name: 'v10r-release-rehearsal', version: '0' } });
		child.stdin.write(`${JSON.stringify({ method: 'initialized' })}\n`);
		let tools: string[] = [];
		for (let attempt = 0; attempt < 20 && tools.length === 0; attempt += 1) {
			await new Promise((resolve) => setTimeout(resolve, 500));
			const status = (await rpc('mcpServerStatus/list', {})) as {
				result?: { data?: { name: string; tools?: Record<string, unknown> }[] };
			};
			tools = Object.keys(status.result?.data?.find((server) => server.name === SERVER)?.tools ?? {});
		}
		record(
			'client',
			'Codex app-server: mcpServerStatus/list lists the tools',
			tools.length === 9,
			`${tools.length} tools`,
		);
		const thread = (await rpc('thread/start', {})) as { result?: { thread?: { id: string } } };
		const called = (await rpc('mcpServer/tool/call', {
			server: SERVER,
			threadId: thread.result?.thread?.id,
			tool: 'get_pattern',
			arguments: { id: 'rate-limiting' },
		})) as { result?: { isError?: boolean; content?: { text: string }[] } };
		const text = called.result?.content?.[0]?.text ?? JSON.stringify(called).slice(0, 200);
		record(
			'client',
			'Codex app-server: mcpServer/tool/call get_pattern (no model turn)',
			called.result?.isError !== true && text.includes('rate-limiting'),
			text.split('\n')[0],
		);
	} finally {
		child.kill();
	}
}

async function rehearse(): Promise<void> {
	const out = join(scratch, 'build');
	const built = run('bun', [join(REPO_ROOT, 'scripts/mcp/build-local-package.ts'), '--out', out], { cwd: REPO_ROOT });
	if (built.code !== 0) throw new Error(built.err);
	const assets = join(out, 'release');
	const sums = readFileSync(join(assets, 'SHA256SUMS'), 'utf8').trim().split('\n');
	const sumsOk = sums.every((line) => {
		const [digest, name] = line.split(/\s+/);
		return sha256Hex(readFileSync(join(assets, name))) === digest;
	});
	record('package', 'staged assets match SHA256SUMS', sumsOk, sums.join('; '));

	const publisher = keygen('publisher');
	const stranger = keygen('stranger');
	const signature = sshSign(publisher.key, join(assets, INTEGRITY_FILE));
	const crossCheck = run(
		'ssh-keygen',
		['-Y', 'verify', '-f', publisher.signers, '-I', PRINCIPAL, '-n', SIGNATURE_NAMESPACE, '-s', signature],
		{ input: readFileSync(join(assets, INTEGRITY_FILE)) },
	);
	record(
		'package',
		'ssh-keygen -Y verify accepts the release signature',
		crossCheck.code === 0,
		crossCheck.out || crossCheck.err,
	);

	const download = join(scratch, 'download');
	mkdirSync(download);
	for (const name of sums.map((line) => line.split(/\s+/)[1])) copyFileSync(join(assets, name), join(download, name));
	copyFileSync(signature, join(download, SIGNATURE_FILE));
	const archive = sums.map((line) => line.split(/\s+/)[1]).find((name) => name.endsWith('.tgz')) as string;
	const unpacked = join(scratch, 'unpacked');
	mkdirSync(unpacked);
	run('tar', ['-xzf', join(download, archive), '-C', unpacked]);
	const release = join(unpacked, archive.replace(/\.tgz$/, ''));
	const bootstrap = join(release, 'launcher.mjs');
	const home = join(scratch, 'store');

	const wrongTrust = run('node', [
		bootstrap,
		'trust',
		publisher.signers,
		'--fingerprint',
		stranger.fingerprint,
		'--home',
		home,
	]);
	record('package', 'trust refuses a fingerprint that is not the file key', wrongTrust.code === 1, wrongTrust.err);
	const trusted = run('node', [
		bootstrap,
		'trust',
		publisher.signers,
		'--fingerprint',
		publisher.fingerprint,
		'--home',
		home,
	]);
	record(
		'package',
		'trust pins the signer confirmed by its ssh-keygen fingerprint',
		trusted.code === 0,
		trusted.out || trusted.err,
	);

	const refusals: [string, string, (dir: string) => string[]][] = [
		[
			'altered server.mjs',
			'server.mjs does not match',
			(dir) => {
				writeFileSync(join(dir, 'server.mjs'), `${readFileSync(join(dir, 'server.mjs'), 'utf8')}\n// altered\n`);
				return ['--signature', join(download, SIGNATURE_FILE)];
			},
		],
		['missing signature', 'no signature', () => []],
		[
			'invalid signature (ssh-keygen signature of another file)',
			'does not match',
			() => {
				const other = join(scratch, 'other.json');
				writeFileSync(other, '{}\n');
				return ['--signature', sshSign(publisher.key, other)];
			},
		],
		[
			'signature by an untrusted key (ssh-keygen)',
			'is not trusted',
			(dir) => {
				const copy = join(scratch, 'stranger-integrity.json');
				copyFileSync(join(dir, INTEGRITY_FILE), copy);
				return ['--signature', sshSign(stranger.key, copy)];
			},
		],
	];
	for (const [name, reason, prepare] of refusals) {
		const dir = unpackedCopy(release, name.replace(/\W+/g, '-'));
		const extra = prepare(dir);
		const refused = run('node', [bootstrap, 'install', dir, ...extra, '--home', home]);
		record('package', `install refuses: ${name}`, refused.code === 1 && refused.err.includes(reason), refused.err);
	}

	const installed = run('node', [
		bootstrap,
		'install',
		release,
		'--signature',
		join(download, SIGNATURE_FILE),
		'--home',
		home,
	]);
	record('package', 'install of the ssh-keygen-signed release', installed.code === 0, installed.out || installed.err);
	const status = launcher(home, 'status');
	record(
		'package',
		'status shows the pinned signer and a verified release',
		status.out.includes('verified, signed by'),
		status.out,
	);

	const session = await stdioSession(home);
	record(
		'package',
		`offline stdio start${offline ? ' (network removed)' : ''}: tools/list`,
		session.tools.length === 9,
		session.tools.join(', '),
	);
	record(
		'package',
		'offline stdio: search_patterns, get_pattern, trace_capability answer',
		session.answers.every((text) => text.length > 0),
		session.answers.map((text) => text.split('\n')[0]).join(' | '),
	);

	const claude = flag('--claude') ?? 'claude';
	if (available(claude)) claudeCode(claude, home);
	else record('client', 'Claude Code', true, 'not available on PATH: not run');
	const codexCommand = flag('--codex') ?? 'codex';
	if (available(codexCommand)) await codex(codexCommand, home);
	else record('client', 'Codex', true, 'not available on PATH: not run');
}

try {
	if (spawnSync('ssh-keygen', ['-?']).error) {
		throw new Error('ssh-keygen (OpenSSH 8.2 or newer) is required for the rehearsal: it signs with temporary keys.');
	}
	await rehearse();
} finally {
	rmSync(scratch, { recursive: true, force: true });
}
for (const outcome of outcomes) {
	console.log(`${outcome.ok ? 'PASS' : 'FAIL'}  [${outcome.lane}] ${outcome.check} — ${outcome.detail}`);
}
const failed = outcomes.filter((outcome) => !outcome.ok).length;
console.log(
	`${outcomes.length - failed}/${outcomes.length} passed; network ${offline ? 'removed' : 'NOT removed (unshare unavailable)'}; temporary keys deleted.`,
);
process.exitCode = failed > 0 ? 1 : 0;
