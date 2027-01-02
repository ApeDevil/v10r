import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { moduleReach } from '#lib/server/module-reach.ts';
import type { CodeReference, CrossingAnswer, CrossingContract } from './crossing-contract.ts';
import { crossingSigns, policyHosts, type ScannedFile } from './crossing-scan.ts';
import { CROSSINGS, SECURITY_QUESTIONS } from './index.ts';

const BROWSER_DIRECTIVES = ['connect-src', 'img-src'];
const GENERATED_MODULE = 'src/routes/[[locale=locale]]/(public)/showcases/wasm/+page.server.ts → ./kernel/kernel.js';

const read = (path: string) => readFileSync(path, 'utf8');
const pathOf = (reference: CodeReference) => reference.split('#')[0];
const nameOf = (reference: CodeReference) => reference.split('#')[1];

const routeModules = (readdirSync('src/routes', { recursive: true }) as string[])
	.filter((path) => /\+server\.ts$|\.server\.ts$|\+(page|layout)\.ts$/.test(path))
	.map((path) => join('src/routes', path));
const reach = moduleReach(['src/hooks.server.ts', 'src/env.ts', 'mcp/server.ts', ...routeModules]);
const serverFiles: ScannedFile[] = reach.modules
	.filter((path) => path.endsWith('.ts'))
	.map((path) => ({ path, source: read(path) }));

async function browserHosts(configuration: string): Promise<string[]> {
	const hosts: string[] = [];
	for (const directive of BROWSER_DIRECTIVES) {
		const policy = policyHosts(configuration, directive);
		hosts.push(...policy.hosts);
		for (const { name, from } of policy.imported) {
			const exported = (await import(/* @vite-ignore */ join(process.cwd(), from)))[name] as string | readonly string[];
			hosts.push(...[exported].flat());
		}
	}
	return hosts;
}

const buildConfiguration = read('vite.config.ts');
const allowedHosts = await browserHosts(buildConfiguration);

const declared = (crossings: readonly CrossingContract[], part: 'opens' | 'accepts' | 'serves' | 'browserHosts') =>
	crossings.flatMap((crossing) => crossing.code[part]);

const guards = new Set(declared(CROSSINGS, 'accepts').flatMap((reference) => nameOf(reference) ?? []));
const scan = (file: ScannedFile) => ({ path: file.path, ...crossingSigns(file, guards) });
const scanned = serverFiles.map(scan);

function undeclaredCrossings(
	files: readonly ReturnType<typeof scan>[],
	hosts: readonly string[],
	crossings: readonly CrossingContract[] = CROSSINGS,
): string[] {
	const openers = new Set(declared(crossings, 'opens').map(pathOf));
	const accepters = new Set(declared(crossings, 'accepts').map(pathOf));
	const known = new Set(declared(crossings, 'browserHosts'));
	const found = files.flatMap(({ path, opens, accepts, unjudgedPackages }) => [
		...(openers.has(path) ? [] : opens.map((sign) => `${path} opens a connection: ${sign}`)),
		...(accepters.has(path) ? [] : accepts.map((sign) => `${path} accepts a secret: ${sign}`)),
		...unjudgedPackages.map((name) => `${path} uses a package nobody judged: ${name}`),
	]);
	return [...found, ...hosts.filter((host) => !known.has(host)).map((host) => `the browser may reach ${host}`)];
}

function missingCode(references: readonly CodeReference[]): string[] {
	return references.filter((reference) => {
		const path = pathOf(reference);
		const name = nameOf(reference);
		return !existsSync(path) || (name !== undefined && !new RegExp(`\\b${name}\\b`).test(read(path)));
	});
}

const enforcersOf = (answer: CrossingAnswer) => ('enforcedBy' in answer ? answer.enforcedBy : []);

function proseOf({ label, from, to, carries, answers, keyExchange }: CrossingContract): string[] {
	const answered = Object.values(answers).flatMap((answer) => [
		'answer' in answer ? answer.answer : '',
		'gap' in answer ? answer.gap : '',
	]);
	return [label, from, to, carries, ...answered, 'statement' in keyExchange ? keyExchange.statement : ''].filter(
		Boolean,
	);
}

describe('no connection enters v10r unnoticed', () => {
	it('scans the server code, and finds what it looks for', () => {
		expect(scanned.length).toBeGreaterThan(500);
		expect(scanned.filter(({ opens }) => opens.length > 0).length).toBeGreaterThan(20);
		expect(scanned.filter(({ accepts }) => accepts.length > 0).length).toBeGreaterThan(15);
		expect(allowedHosts.length).toBeGreaterThan(5);
		expect(reach.unresolved.filter((missing) => missing !== GENERATED_MODULE)).toEqual([]);
	});

	it('every connection, accepted secret and browser host belongs to a declared crossing', () => {
		expect(undeclaredCrossings(scanned, allowedHosts)).toEqual([]);
	});

	it('every file and name a crossing cites exists', () => {
		const cited = CROSSINGS.flatMap(({ code, answers }) => [
			...code.opens,
			...code.accepts,
			...code.serves,
			...Object.values(answers).flatMap(enforcersOf),
		]);
		expect(missingCode(cited)).toEqual([]);
	});

	it('no declaration outlives the code it describes', () => {
		const signs = new Map(scanned.map((file) => [file.path, file]));
		const called = new Set([...signs.values()].flatMap(({ accepts }) => accepts));
		const idle = [
			...declared(CROSSINGS, 'opens').filter((reference) => !signs.get(pathOf(reference))?.opens.length),
			...declared(CROSSINGS, 'accepts').filter((reference) => {
				const guard = nameOf(reference);
				return guard ? !called.has(guard) : !signs.get(reference)?.accepts.length;
			}),
			...declared(CROSSINGS, 'serves').filter((reference) => !signs.has(reference)),
			...declared(CROSSINGS, 'browserHosts').filter((host) => !allowedHosts.includes(host)),
		];
		expect(idle).toEqual([]);
	});
});

describe('every crossing answers', () => {
	it('has its own id and label', () => {
		expect(new Set(CROSSINGS.map(({ id }) => id)).size).toBe(CROSSINGS.length);
		expect(new Set(CROSSINGS.map(({ label }) => label)).size).toBe(CROSSINGS.length);
	});

	it.each(CROSSINGS.map((crossing) => [crossing.id, crossing] as const))('%s: all seven questions, in order', (_id, {
		answers,
	}) => {
		expect(Object.keys(answers)).toEqual(SECURITY_QUESTIONS);
		for (const answer of Object.values(answers)) {
			if (answer.standing === 'enforced') expect(answer.enforcedBy).not.toEqual([]);
			if (answer.standing === 'weak' || answer.standing === 'missing') expect(answer.gap).not.toBe('');
			if (answer.standing !== 'missing') expect(answer.answer).not.toBe('');
		}
	});

	it('claims no measured key exchange before a measurement exists', () => {
		expect(CROSSINGS.filter(({ keyExchange }) => keyExchange.standing === 'measured')).toEqual([]);
	});

	it('names no host, setting or file in its words', () => {
		const settingHostOrPath =
			/\b[A-Z][A-Z0-9]*_[A-Z0-9_]+\b|\b[a-z0-9-]+\.(com|co|org|net|dev|io|link|ts|rs)\b|https?:/;
		expect(CROSSINGS.flatMap(proseOf).filter((text) => settingHostOrPath.test(text))).toEqual([]);
	});
});

describe('the list can be read by a static page', () => {
	it('loads nothing but its own folder: no server code, no package, no setting', () => {
		const { modules, packages, unresolved } = moduleReach(['src/lib/server/crossings/index.ts']);
		expect(modules.length).toBeGreaterThan(5);
		expect(modules.filter((path) => !path.startsWith('src/lib/server/crossings/'))).toEqual([]);
		expect(modules).not.toContain('src/lib/server/crossings/crossing-scan.ts');
		expect([...packages, ...unresolved]).toEqual([]);
	});

	it('survives being written to a file and read again', () => {
		expect(JSON.parse(JSON.stringify(CROSSINGS))).toEqual(CROSSINGS);
	});
});

describe('the gate sees a planted violation', () => {
	const planted = (source: string, path = 'src/lib/server/planted.ts') =>
		undeclaredCrossings([...scanned, scan({ path, source })], allowedHosts);

	it.each([
		['a fetch', "await fetch('https://example.test')"],
		['a fetch through the global object', "await globalThis.fetch('https://example.test')"],
		['the fetch of a request', "export const load = ({ fetch }) => fetch('https://example.test')"],
		['the fetch of an event', "export const GET = (event) => event.fetch('https://example.test')"],
		['a fetch handed on', 'createClient({ fetch })'],
		['a fetch handed on under another name', 'createClient({ request: fetch })'],
		['a fetch used when none is handed in', 'export const ask = (request = fetch) => request(address)'],
		['a socket', "new WebSocket('wss://example.test')"],
		['a provider library', "import Stripe from 'stripe'"],
		['a provider library loaded late', "const { Redis } = await import('@upstash/redis')"],
		['a re-exported provider library', "export { Pool } from '@neondatabase/serverless'"],
		['a plain network module', "import { connect } from 'node:tls'"],
		['a name lookup', "import { resolve4 } from 'node:dns/promises'"],
	])('%s', (_what, source) => {
		expect(planted(source)).toEqual([expect.stringContaining('src/lib/server/planted.ts opens a connection')]);
	});

	it('a package nobody judged', () => {
		expect(planted("import { send } from 'some-new-sdk'")).toEqual([
			'src/lib/server/planted.ts uses a package nobody judged: some-new-sdk',
		]);
	});

	it.each([
		['a key in a header', "export const POST = ({ request }) => request.headers.get('x-api-key')"],
		['a secret in the address', "export const GET = ({ url }) => url.searchParams.get('token')"],
		['a secret compared', 'export const POST = async () => secretsEqual(given, known)'],
		['a signed message opened', 'export const POST = async () => stripe.webhooks.constructEvent(body, given, known)'],
		['a declared guard on a new endpoint', 'export const POST = ({ request }) => verifyAdminMcpBearer(request)'],
	])('%s', (_what, source) => {
		expect(planted(source, 'src/routes/api/planted/+server.ts')).toEqual([
			expect.stringContaining('src/routes/api/planted/+server.ts accepts a secret'),
		]);
	});

	it.each(BROWSER_DIRECTIVES)('a new host in %s', async (directive) => {
		const opening = `'${directive}': [`;
		const changed = buildConfiguration.replace(opening, `${opening}'https://planted.example', `);
		expect(changed).not.toBe(buildConfiguration);
		expect(undeclaredCrossings(scanned, await browserHosts(changed))).toEqual([
			'the browser may reach planted.example',
		]);
	});

	it.each(CROSSINGS.map((crossing) => [crossing.id, crossing] as const))('%s taken off the list', (id, { code }) => {
		const rest = CROSSINGS.filter((crossing) => crossing.id !== id);
		const shared = new Set([
			...declared(rest, 'opens'),
			...declared(rest, 'accepts').map(pathOf),
			...declared(rest, 'browserHosts'),
		]);
		const signed = [...code.opens, ...code.accepts.filter((reference) => !nameOf(reference)), ...code.browserHosts];
		const violations = undeclaredCrossings(scanned, allowedHosts, rest).join('\n');
		for (const part of signed.filter((each) => !shared.has(each))) expect(violations).toContain(part);
	});

	it('a declared file or name that is gone', () => {
		expect(missingCode(['src/lib/server/gone.ts', 'src/hooks.server.ts#goneGuard', 'src/hooks.server.ts'])).toEqual([
			'src/lib/server/gone.ts',
			'src/hooks.server.ts#goneGuard',
		]);
	});

	it.each([
		['a fetch its caller hands in', 'export const ask = (fetch: typeof globalThis.fetch) => fetch(address)'],
		['the type of fetch', 'export interface Options { fetch?: typeof fetch }'],
		['a type of a provider library', "import type Stripe from 'stripe'"],
		['an ordinary header', "export const GET = ({ request }) => request.headers.get('accept-language')"],
	])('and stays quiet about %s', (_what, source) => {
		expect(planted(source)).toEqual([]);
	});
});
