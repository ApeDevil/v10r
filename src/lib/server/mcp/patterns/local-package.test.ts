import { type ChildProcessWithoutNullStreams, spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { REGISTRY } from '#lib/server/patterns/index.ts';
import { contentDigest, INTEGRITY_FILE, verifyPackage } from '#mcp/local/integrity.ts';
import { EXCERPT_ALLOWLIST } from './excerpts';
import { publicPatternRegistry } from './tools';

const BUILD_MS = 60_000;
const scratch = mkdtempSync(join(tmpdir(), 'v10r-local-package-'));
const empty = mkdtempSync(join(tmpdir(), 'v10r-local-cwd-'));
const networkRemoved = spawnSync('unshare', ['-rn', 'true']).status === 0;

interface RpcAnswer {
	id: number;
	result?: { content?: { text: string }[]; isError?: boolean; tools?: { name: string; description: string }[] };
	error?: { code: number };
}

let packageDir: string;
let child: ChildProcessWithoutNullStreams;
let rpc: (method: string, params: unknown) => Promise<RpcAnswer>;

beforeAll(async () => {
	const built = spawnSync('bun', ['scripts/mcp/build-local-package.ts', '--out', scratch], { encoding: 'utf8' });
	if (built.status !== 0) throw new Error(built.stderr);
	packageDir = join(scratch, 'v10r-patterns-local-0.1.0');
	const server = join(packageDir, 'server.mjs');
	const node = ['node', '--permission', `--allow-fs-read=${server}`, server];
	child = spawn(networkRemoved ? 'unshare' : node[0], networkRemoved ? ['-rn', ...node] : node.slice(1), {
		cwd: empty,
		env: { PATH: process.env.PATH ?? '' },
	});
	const pending = new Map<number, (answer: RpcAnswer) => void>();
	let buffer = '';
	child.stdout.on('data', (chunk) => {
		buffer += chunk;
		for (let end = buffer.indexOf('\n'); end >= 0; end = buffer.indexOf('\n')) {
			const line = buffer.slice(0, end);
			buffer = buffer.slice(end + 1);
			if (line.trim()) {
				const answer = JSON.parse(line) as RpcAnswer;
				pending.get(answer.id)?.(answer);
			}
		}
	});
	let next = 0;
	rpc = (method, params) =>
		new Promise((answer) => {
			next += 1;
			pending.set(next, answer);
			child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: next, method, params })}\n`);
		});
	await rpc('initialize', {
		protocolVersion: '2025-11-25',
		capabilities: {},
		clientInfo: { name: 'parity', version: '0' },
	});
}, BUILD_MS);

afterAll(() => {
	child?.stdin.end();
	child?.kill();
	rmSync(scratch, { recursive: true, force: true });
	rmSync(empty, { recursive: true, force: true });
});

const deepIds = REGISTRY.patterns.filter((pattern) => pattern.tier === 'deep').map((pattern) => pattern.id);
const excerptPaths = [...EXCERPT_ALLOWLIST].sort().slice(0, 40);
const CALLS: [string, unknown][] = [
	['search_patterns', { query: 'rate limiting' }],
	['search_patterns', { query: '*' }],
	['search_patterns', { query: 'anmeldung passkey', terms: true }],
	['search_patterns', { query: 'auth', detail: 'compact', category: 'security' }],
	...deepIds.slice(0, 30).map((id): [string, unknown] => ['get_pattern', { id }]),
	['get_pattern', { ids: deepIds.slice(0, 5), sections: ['invariants'] }],
	['trace_capability', { capability: 'authentication' }],
	['recommend_emulation_plan', { capabilities: ['passkeys', 'rate limiting'], detail: 'outline' }],
	['explore_patterns', { id: deepIds[0] }],
	['explore_architecture', { example: 'local-image-processing', include_cost: true }],
	['check_architecture', { model: { nodes: [] } }],
	[
		'validate_snippet',
		{ snippet: '<script>let x = 1;</script><button style="color:#fff">a</button>', language: 'svelte' },
	],
	...excerptPaths.map((path): [string, unknown] => ['get_file_excerpt', { path, max_lines: 40 }]),
	['get_file_excerpt', { path: excerptPaths[0], max_lines: -5 }],
];
const INVALID_CALLS: [string, unknown][] = [
	['get_file_excerpt', { path: '.env' }],
	['get_file_excerpt', { path: '../../etc/passwd' }],
	['get_file_excerpt', { path: '/etc/passwd' }],
	['get_pattern', {}],
	['get_pattern', { id: 42 }],
	['get_pattern', { id: 'no-such-pattern' }],
	['get_pattern', { ids: deepIds.slice(0, 9) }],
	['search_patterns', { query: '' }],
	['search_patterns', { query: 'x'.repeat(5_000) }],
	['trace_capability', {}],
	['recommend_emulation_plan', { capabilities: 'passkeys' }],
	['explore_architecture', { example: 'no-such-example' }],
	['check_architecture', { model: 'not a model' }],
	['validate_snippet', { snippet: '' }],
	['validate_snippet', { snippet: 'a'.repeat(200_000) }],
];

function text(result: { content?: { text: string }[] } | undefined): string {
	return (result?.content ?? []).map((part) => part.text).join('\n');
}

describe(`local package served offline (${networkRemoved ? 'network namespace removed' : 'network present'}, node --permission)`, () => {
	it('verifies against the digest of its own integrity manifest, and its manifest names the nine public tools', () => {
		const digest = contentDigest(readFileSync(join(packageDir, INTEGRITY_FILE)));
		const verdict = verifyPackage(packageDir, digest);
		expect(verdict.ok).toBe(true);
		if (verdict.ok)
			expect(verdict.integrity.snapshot.tools).toEqual(publicPatternRegistry.tools.map((tool) => tool.name));
	});

	it('lists exactly the hosted public tools', async () => {
		const listed = await rpc('tools/list', {});
		expect(listed.result?.tools?.map(({ name, description }) => ({ name, description }))).toEqual(
			publicPatternRegistry.tools.map(({ name, description }) => ({ name, description })),
		);
	});

	it(
		'answers valid and invalid calls byte-identically to the hosted public registry',
		async () => {
			const differing: string[] = [];
			const accepted: string[] = [];
			for (const [name, args] of [...CALLS, ...INVALID_CALLS]) {
				const local = await rpc('tools/call', { name, arguments: args });
				const hosted = await publicPatternRegistry.dispatch(name, args as Record<string, unknown>);
				if (local.error) {
					differing.push(`${name} ${JSON.stringify(args).slice(0, 60)}: protocol error ${local.error.code}`);
					continue;
				}
				if (!local.result?.isError && INVALID_CALLS.some((call) => call[0] === name && call[1] === args)) {
					accepted.push(`${name} ${JSON.stringify(args).slice(0, 60)}`);
				}
				if (text(local.result) !== text(hosted) || Boolean(local.result?.isError) !== Boolean(hosted.isError)) {
					differing.push(`${name} ${JSON.stringify(args).slice(0, 60)}`);
				}
			}
			expect(differing).toEqual([]);
			expect(accepted).toEqual([]);
		},
		BUILD_MS,
	);

	it('refuses tools the public surface does not have with the protocol error -32602', async () => {
		for (const name of ['set_mcp_page_message', 'get_mcp_demo_state', 'no_such_tool']) {
			expect((await rpc('tools/call', { name, arguments: {} })).error?.code).toBe(-32602);
		}
	});
});

describe('local package build', () => {
	it('is the source of the committed release record shape', () => {
		const record = JSON.parse(readFileSync(resolve('mcp/local/release.json'), 'utf8')) as { files: { path: string }[] };
		expect(record.files.map((file) => file.path)).toEqual(['README.md', 'launcher.mjs', 'package.json', 'server.mjs']);
	});
});
