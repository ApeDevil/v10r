import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import ts from 'typescript';
import * as v from 'valibot';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ClientActionContract } from '#lib/client-actions/contract.ts';
import { createClientActionRunner } from '#lib/client-actions/runner.ts';
import { conformsToSchema } from '#lib/server/ai/mcp-client/disclosure.ts';
import { listPeerTools, type PeerConnection } from '#lib/server/ai/mcp-client/peer-tools.ts';
import registryJson from './registry.json';
import type { Registry } from './schema.ts';

const ROOT = resolve(import.meta.dirname, '..');
const read = (file: string) => readFileSync(join(ROOT, file), 'utf8');
const registry = registryJson as unknown as Registry;

function cardNote(id: string, opening: string): string {
	const notes = registry.patterns.find((record) => record.id === id)?.emulation_notes ?? [];
	const note = notes.find((text) => text.startsWith(opening));
	if (!note) throw new Error(`${id} no longer publishes a note that opens with "${opening}"`);
	return note;
}

afterEach(() => {
	vi.useRealTimers();
	vi.doUnmock('#lib/server/cache/index.ts');
	vi.doUnmock('$app/env');
	vi.doUnmock('@upstash/ratelimit');
	vi.resetModules();
	vi.restoreAllMocks();
});

type Store = 'slow' | 'failing' | 'absent';

async function limiterAnswers(store: Store, attempts: number): Promise<boolean[]> {
	vi.doMock('#lib/server/cache/index.ts', () => ({ redis: store === 'absent' ? null : {} }));
	vi.doMock('$app/env', () => ({ dev: false, building: false, browser: false }));
	vi.doMock('@upstash/ratelimit', () => ({
		Ratelimit: class {
			static slidingWindow() {
				return {};
			}
			limit() {
				return store === 'slow' ? new Promise(() => {}) : Promise.reject(new Error('ECONNREFUSED'));
			}
		},
	}));
	vi.spyOn(console, 'error').mockImplementation(() => {});
	const { createLimiter } = await import('#lib/server/http/rate-limit.ts');
	const limiter = createLimiter('rl:guidance', 2, '1 m', { onTimeout: 'closed' });
	vi.useFakeTimers();
	const answers: boolean[] = [];
	for (let attempt = 0; attempt < attempts; attempt++) {
		const answer = limiter.limit('caller');
		await vi.advanceTimersByTimeAsync(1_500);
		answers.push((await answer).success);
	}
	return answers;
}

const LIMITER = /limiter|rate.?limit|\bper-\w+ limit/i;
const OUTAGE =
	/unavailable|unreachable|without redis|\b(redis|upstash|store|it) is (out|down)\b|\bfailing\b|\babsent\b/i;
const REFUSAL = /\brefuses?\b|\bclosed\b/i;
const FAIL_CLOSED = /\bfail(s|ed|ing)?[- ]closed\b/i;
const COUNTS_ON = /\bcount|\bnever\b|\bno refuse|per instance|in process memory/i;
const PAST = /\bthe then\b/i;

function statements(text: string): string[] {
	return text
		.replace(/<\/?(em|strong|code)[^>]*>/g, '')

		.replace(/<br>/g, '\u0000')
		.replace(/\n(?=\s*(\||[-*] |#|\n))/g, '\u0000')
		.split('\u0000')
		.flatMap((block) => block.replace(/\s+/g, ' ').split(/(?<=[.!?])\s+(?=[A-Z`*(])/));
}

function limiterDrift(file: string, text: string): string[] {
	const aboutLimiters = /rate-limit/.test(file);
	return statements(text).filter((statement) => {
		if (!aboutLimiters && !LIMITER.test(statement)) return false;
		if (COUNTS_ON.test(statement) || PAST.test(statement)) return false;
		if (FAIL_CLOSED.test(statement)) return !/\bslow/i.test(statement);
		return OUTAGE.test(statement) && REFUSAL.test(statement) && /redis|upstash|store/i.test(statement);
	});
}

const DATED_RECORDS = 'docs/blueprint/architecture/pattern-ontology-engineering/';
const GENERATED = 'docs/pattern-library/';

function publishedGuidance(): string[] {
	return execSync('git ls-files -co --exclude-standard docs src/routes', { cwd: ROOT, maxBuffer: 16 * 1024 * 1024 })
		.toString()
		.split('\n')
		.filter((file) => /^docs\/.*\.md$|\/showcases\/.*\.svelte$/.test(file))
		.filter((file) => !file.startsWith(DATED_RECORDS) && !file.startsWith(GENERATED))
		.filter((file) => existsSync(join(ROOT, file)));
}

function strings(value: unknown): string[] {
	if (typeof value === 'string') return [value];
	return value && typeof value === 'object' ? Object.values(value).flatMap(strings) : [];
}

describe('what the guidance says about limiters without Redis', () => {
	it('the limiter counts per instance when Redis is gone, and refuses only while it is slow', async () => {
		expect(await limiterAnswers('absent', 3)).toEqual([true, true, false]);
		vi.useRealTimers();
		vi.resetModules();
		expect(await limiterAnswers('failing', 3)).toEqual([true, true, false]);
		vi.useRealTimers();
		vi.resetModules();
		expect(await limiterAnswers('slow', 1)).toEqual([false]);
	});

	it('no published page or card says that a limiter refuses everyone without Redis', () => {
		const files = publishedGuidance();
		expect(files.length).toBeGreaterThan(200);
		const drift = files.flatMap((file) => limiterDrift(file, read(file)).map((statement) => `${file}: ${statement}`));
		const cards = registry.patterns.flatMap((record) =>
			strings(record).flatMap((text) => limiterDrift(record.id, text).map((statement) => `${record.id}: ${statement}`)),
		);
		expect([...drift, ...cards]).toEqual([]);
	});

	it.each([
		[
			'mcp-authorization.md',
			'Rate limits use Upstash and fail closed in production when Redis is unavailable\n(`x.ts`).',
		],
		['development.md', '| Abuse | per-IP limit of 3/h via `createLimiter` (Upstash, fail-closed in production) | x |'],
		[
			'showcases/abuse/rate-limits/+page.svelte',
			'Redis-unavailable behavior differs: <em>fail closed</em> in production.',
		],
		['inventory.md', '| abuse | anyone | Redis | captcha 30/min; per-email limit fails closed | bounded |'],
		['external-service.md', 'Every lab bucket: closed when the limiter store is slow, and when it is unavailable.'],
		['card', "The lab's limiter policy refuses a request when the limiter store is slow, failing or absent."],
	])('a planted mismatch is found: %s', (file, statement) => {
		expect(limiterDrift(file, `The page opens.\n\n${statement}\n\nIt goes on.`)).toHaveLength(1);
	});
});

interface ImportClosure {
	run: Set<string>;
	types: Set<string>;
	packages: Set<string>;
	typePackages: Set<string>;
}

function localFile(from: string, specifier: string): string | null {
	const base = specifier.startsWith('#lib/')
		? join(ROOT, 'src/lib', specifier.slice(5))
		: specifier.startsWith('.')
			? join(dirname(from), specifier)
			: null;
	if (!base) return null;
	const found = [base, `${base}.ts`, join(base, 'index.ts')].find((file) => file.endsWith('.ts') && existsSync(file));
	if (!found) throw new Error(`${from} imports ${specifier}, which is not a file`);
	return found;
}

function importClosure(starts: string[]): ImportClosure {
	const run = new Set<string>();
	const types = new Set<string>();
	const packages = new Set<string>();
	const typePackages = new Set<string>();
	const visit = (file: string, typeOnly: boolean) => {
		if (run.has(file) || (typeOnly && types.has(file))) return;
		(typeOnly ? types : run).add(file);
		for (const statement of ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest).statements) {
			if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) continue;
			if (!statement.moduleSpecifier || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
			const erased = ts.isImportDeclaration(statement)
				? statement.importClause?.phaseModifier === ts.SyntaxKind.TypeKeyword
				: statement.isTypeOnly;
			const specifier = statement.moduleSpecifier.text;
			const next = localFile(file, specifier);
			if (next) visit(next, typeOnly || erased);
			else if (!specifier.startsWith('node:')) {
				const name = specifier
					.split('/')
					.slice(0, specifier.startsWith('@') ? 2 : 1)
					.join('/');
				(typeOnly || erased ? typePackages : packages).add(name);
			}
		}
	};
	for (const start of starts) visit(join(ROOT, start), false);
	for (const file of run) types.delete(file);
	for (const name of packages) typePackages.delete(name);
	return { run, types, packages, typePackages };
}

function fileCountDrift(note: string, closure: ImportClosure): string | null {
	const stated = /(\d+) files run, (\d+) more hold types/.exec(note);
	const actual = `${closure.run.size} files run, ${closure.types.size} more hold types`;
	return stated?.[0] === actual ? null : `the card says "${stated?.[0]}", the imports say "${actual}"`;
}

describe('what an adopter copies from the MCP client card', () => {
	const MCP_CLIENT = 'src/lib/server/ai/mcp-client';
	const START = ['peer-tools.ts', 'projection.ts', 'peer-call.ts'];
	const closure = importClosure(START.map((file) => `${MCP_CLIENT}/${file}`));
	const note = cardNote('mcp-client', 'Start from');

	it('the files it names pull in as many files, and the packages, that it states', () => {
		for (const file of START) expect(note).toContain(file);
		expect(fileCountDrift(note, closure)).toBeNull();
		const [name, ...others] = closure.packages;
		expect(others).toEqual([]);
		expect([...closure.typePackages]).toEqual(['ai']);
		expect(note).toContain('ai for types only');
		const installed = JSON.parse(read('package.json')).dependencies[name] as string;
		expect(note).toContain(`${name} ${installed.split('.').slice(0, 2).join('.')}`);
	});

	it('a planted wrong count is found', () => {
		expect(fileCountDrift(note.replace('14 files run', '13 files run'), closure)).toContain('13 files run');
		expect(fileCountDrift('Start from peer-tools.ts: 14 files.', closure)).not.toBeNull();
	});

	it('the egress files need nothing but each other and Node', () => {
		const files = ['egress-address.ts', 'pinned-fetch.ts', 'peer-egress.ts'];
		const egress = cardNote('mcp-client', 'To fetch any address');
		for (const file of files) expect(egress).toContain(file);
		const { run, types, packages } = importClosure(files.map((file) => `src/lib/server/http/${file}`));
		expect([run.size, types.size, packages.size]).toEqual([files.length, 0, 0]);
	});
});

async function partnerWithEndlessPages(client: Client): Promise<{ pagesRead: () => number }> {
	const [near, far] = InMemoryTransport.createLinkedPair();
	let pages = 0;
	far.onmessage = (message) => {
		if (!('id' in message) || !('method' in message)) return;
		const answer =
			message.method === 'initialize'
				? {
						protocolVersion: (message.params as { protocolVersion: string }).protocolVersion,
						capabilities: { tools: {} },
						serverInfo: { name: 'partner', version: '1' },
					}
				: {
						tools: [{ name: `tool${++pages}`, inputSchema: { type: 'object' } }],
						...(pages < 20 ? { nextCursor: String(pages) } : {}),
					};
		void far.send({ jsonrpc: '2.0', id: message.id, result: answer } as Parameters<typeof far.send>[0]);
	};
	await far.start();
	await client.connect(near);
	return { pagesRead: () => pages };
}

describe('the known gaps that cards name are still there; whoever closes one drops its note', () => {
	const gaps = cardNote('mcp-client', 'Known gaps in those files');

	it('the page bound does nothing until the client gets listMaxPages', async () => {
		expect(gaps).toContain('listMaxPages');
		const asBuilt = new Client({ name: 'guidance', version: '1' });
		const unbounded = await partnerWithEndlessPages(asBuilt);
		const listing = await listPeerTools({ peer: { id: 'partner' }, client: asBuilt } as unknown as PeerConnection);
		expect(unbounded.pagesRead()).toBe(20);
		expect(listing.flags).toEqual([]);

		const asAdvised = new Client({ name: 'guidance', version: '1' }, { listMaxPages: 8 });
		const bounded = await partnerWithEndlessPages(asAdvised);
		await expect(asAdvised.listTools()).rejects.toThrow('listMaxPages');
		expect(bounded.pagesRead()).toBe(8);
	});

	it('one validator judges a second schema with the same $id by the first', () => {
		expect(gaps).toContain('$id');
		const schema = (type: string) => ({
			$id: 'https://partner.example/guidance',
			type: 'object',
			properties: { value: { type } },
		});
		expect(conformsToSchema(schema('string'), { value: 'text' })).toBe(true);
		expect(conformsToSchema(schema('number'), { value: 7 })).toBe(false);
	});

	it('an action that ignores its abort signal still acts after it is reported as timed out', async () => {
		expect(cardNote('agent-actions', 'Check the abort signal')).toContain('timed out');
		vi.useFakeTimers();
		const contract: ClientActionContract<Record<string, never>> = {
			name: 'slow_action',
			description: 'waits, then acts',
			input: v.strictObject({}),
			timeoutMs: 100,
		};
		const acted: string[] = [];
		const runner = createClientActionRunner([contract]);
		runner.register(contract, async (_input, { signal }) => {
			await new Promise((done) => setTimeout(done, 200));
			acted.push(signal.aborted ? 'after the abort' : 'in time');
			return { status: 'completed' };
		});
		const answer = runner.run({ callId: 'call', name: contract.name, input: {} });
		await vi.advanceTimersByTimeAsync(300);
		expect((await answer).status).toBe('timed_out');
		expect(acted).toEqual(['after the abort']);
	});
});
