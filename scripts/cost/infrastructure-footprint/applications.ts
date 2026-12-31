import { createHash, randomBytes } from 'node:crypto';
import { BROWSER_CLIENT, type CrawlClient, type CrawlSite, linkedAddresses } from '../crawl-regression.ts';
import { readable } from '../request-replay.ts';
import { CAPABILITIES } from './capabilities.ts';
import type { ConfigurationName, Service } from './configurations.ts';
import {
	type CapabilityOutcome,
	FORM,
	fields,
	json,
	MCP_HOST,
	refused,
	SCRIPT,
	SERVED,
	signInByMail,
	type Visitor,
	whole,
	withHeaders,
} from './visitor-requests.ts';

export interface Essential {
	name: string;
	use(): Promise<CapabilityOutcome>;
}

/** While `lost` is configured and does not answer, exactly the probes in `keeps` still work. */
export interface OutageExpectation {
	lost: Service;
	keeps: readonly string[];
}

export interface ApplicationType {
	name: string;
	/** The first configuration, by standing parts, that serves every essential. */
	smallest: ConfigurationName;
	/** Leaving out any of these must cost at least one essential. */
	services: readonly Service[];
	/** Used in order by one visitor; a later one may rest on what an earlier one left behind. */
	essentials(visitor: Visitor, site: CrawlSite): readonly Essential[];
	/** Asked again during and after each outage. Absent for an application without a service. */
	probes?(visitor: Visitor): Readonly<Record<string, () => Promise<CapabilityOutcome>>>;
	outages: readonly OutageExpectation[];
	/** The work whose CPU time is read, repeated on a warm instance. */
	repeated?(visitor: Visitor): () => Promise<CapabilityOutcome>;
}

const AGENT: CrawlClient = { name: 'agent', headers: { 'user-agent': 'agent/1.0', accept: '*/*' } };
const ORIGIN = 'http://localhost';
const signedInAs = (session: string | undefined, client = SCRIPT) => withHeaders(client, { cookie: session ?? '' });

const shared = (name: string, visitor: Visitor): Essential => {
	const capability = CAPABILITIES.find((candidate) => candidate.name === name);
	if (!capability) throw new Error(`no capability ${name}`);
	return { name, use: () => capability.use(visitor) };
};

const REFERENCE_SECTIONS = /^\/(?:docs|ontology)(?:\/|$)/;
/** Far fewer would mean that the links were not followed. */
const LEAST_REFERENCE_PAGES = 300;

const STATIC_REFERENCE: ApplicationType = {
	name: 'static reference',
	smallest: 'static-only',
	services: [],
	outages: [],
	essentials: (visitor, site) => [
		shared('Read a page, in three languages', visitor),
		shared('Look up a pattern in the quick search', visitor),
		{
			name: 'Reach every reference page by its links',
			async use() {
				const reached = new Set([
					'/docs/pattern-library',
					'/docs/blueprint',
					'/docs/foundation',
					'/docs/stack',
					'/ontology',
				]);
				const withoutFile: string[] = [];
				for (const address of reached) {
					const page = await site.answer(address, BROWSER_CLIENT, false);
					if (page.answeredBy === 'function' || page.status >= 400) withoutFile.push(address);
					if (!page.contentType.includes('html')) continue;
					for (const link of linkedAddresses(page.body, address)) {
						const path = link.split('?')[0];
						if (REFERENCE_SECTIONS.test(path)) reached.add(path);
					}
				}
				if (reached.size < LEAST_REFERENCE_PAGES) return refused(`only ${reached.size} pages can be reached`);
				return withoutFile.length > 0
					? refused(`${withoutFile.length} of ${reached.size} have no file: ${withoutFile[0]}`)
					: { ...SERVED, loss: `${reached.size} addresses` };
			},
		},
		{
			name: 'Read without running a script',
			async use() {
				const { body } = await visitor.ask('/docs/foundation/principles');
				const withoutScripts = readable(body.replace(/<script\b[\s\S]*?<\/script>/g, ''));
				return withoutScripts.split(/\s+/).length > 300 ? SERVED : refused('the file carries no text');
			},
		},
		{
			name: 'Read as Markdown, from an index for agents',
			async use() {
				const index = whole(await visitor.ask('/llms.txt', AGENT), '/docs');
				if (index.outcome !== 'served') return index;
				return whole(await visitor.ask('/docs/foundation/principles.md', AGENT), /^#+ /m);
			},
		},
	],
};

interface EditedSheet {
	id: string;
	version: number;
	text: string;
}

/** One person's edited sheet, through the interface the browser uses. */
function sheetOf(visitor: Visitor) {
	const sheet: EditedSheet = { id: '', version: 0, text: '' };
	const address = () => `/api/desk/files/${sheet.id}`;
	const put = (text: string, expectedVersion: number, session = visitor.session) =>
		visitor.ask(address(), signedInAs(session), {
			method: 'PUT',
			body: JSON.stringify({ expectedVersion, cells: { A1: { v: text } } }),
		});
	const reads = async (text: string, session = visitor.session) => {
		const answer = await visitor.ask(address(), signedInAs(session));
		return answer.status === 200 && answer.body.includes(text);
	};
	return {
		sheet,
		address,
		put,
		reads,
		async create(): Promise<CapabilityOutcome> {
			const answer = await visitor.ask(
				'/api/desk/files',
				signedInAs(visitor.session),
				json({ type: 'spreadsheet', name: 'Footprint' }),
			);
			if (answer.status !== 201) return refused(`status ${answer.status}`);
			const { data } = JSON.parse(answer.body) as { data: { file: { id: string }; spreadsheet: { version: number } } };
			sheet.id = data.file.id;
			sheet.version = data.spreadsheet.version;
			return SERVED;
		},
		async save(text: string): Promise<CapabilityOutcome> {
			const answer = await put(text, sheet.version);
			if (answer.status !== 200) return refused(`status ${answer.status}`);
			sheet.version = (JSON.parse(answer.body) as { data: { version: number } }).data.version;
			sheet.text = text;
			return SERVED;
		},
	};
}

async function signIn(visitor: Visitor, email: string): Promise<CapabilityOutcome> {
	const { session, missing } = await signInByMail(visitor, email);
	return session ? SERVED : refused(missing ?? 'no session');
}

const SIGN_IN = 'Sign in';
const KEEP_WORKING = 'Keep working with an open session';
const FIND_AGAIN = 'Find what was saved before';

const AUTHENTICATED_EDITOR: ApplicationType = {
	name: 'authenticated editor',
	smallest: 'without-redis',
	services: ['postgres', 'mail'],
	outages: [
		{ lost: 'mail', keeps: [KEEP_WORKING, FIND_AGAIN] },
		{ lost: 'postgres', keeps: [] },
		{ lost: 'redis', keeps: [SIGN_IN, KEEP_WORKING, FIND_AGAIN] },
	],
	essentials(visitor) {
		const { sheet, address, put, reads, create, save } = sheetOf(visitor);
		let otherSession: string | undefined;
		return [
			{
				name: SIGN_IN,
				async use() {
					const { session, missing } = await signInByMail(visitor, 'editor@example.test');
					visitor.session = session;
					return session ? SERVED : refused(missing ?? 'no session');
				},
			},
			{ name: 'Create a document', use: create },
			{
				name: 'Save it and open it again',
				async use() {
					const saved = await save('first text');
					if (saved.outcome !== 'served') return saved;
					return (await reads('first text')) ? SERVED : refused('nothing was kept');
				},
			},
			{
				name: 'Refuse a save over a newer version',
				async use() {
					const { status } = await put('late text', sheet.version - 1);
					if (status !== 409) return refused(`status ${status}`);
					return (await reads(sheet.text)) ? SERVED : refused('the newer text is gone');
				},
			},
			{
				name: 'Keep it from everybody else',
				async use() {
					const { session, missing } = await signInByMail(visitor, 'other@example.test');
					if (!session) return refused(missing ?? 'no session');
					otherSession = session;
					const read = await visitor.ask(address(), signedInAs(session));
					const written = await put('foreign text', sheet.version, session);
					const anonymous = await visitor.ask(address(), SCRIPT);
					const statuses = [read.status, written.status, anonymous.status].join(', ');
					return statuses === '404, 404, 401' ? SERVED : refused(`statuses ${statuses}`);
				},
			},
			{
				name: 'Sign out for good',
				async use() {
					const files = async () => (await visitor.ask('/api/desk/files', signedInAs(otherSession))).status;
					const before = await files();
					const left = await visitor.ask('/api/auth/sign-out', signedInAs(otherSession), json({}));
					const statuses = [before, left.status, await files()].join(', ');
					return statuses === '200, 200, 401' ? SERVED : refused(`statuses ${statuses}`);
				},
			},
		];
	},
	probes(visitor) {
		const { create, save, reads, sheet } = sheetOf(visitor);
		let turn = 0;
		return {
			[SIGN_IN]: () => signIn(visitor, `probe-${turn++}@example.test`),
			async [KEEP_WORKING]() {
				if (!sheet.id) {
					const created = await create();
					if (created.outcome !== 'served') return created;
				}
				return save(`text ${turn++}`);
			},
			[FIND_AGAIN]: async () => ((await reads(sheet.text)) ? SERVED : refused('the saved text cannot be read')),
		};
	},
	repeated(visitor) {
		const { create, save, sheet } = sheetOf(visitor);
		return async () => (sheet.id ? save(`text ${sheet.version}`) : create());
	},
};

/** The model the showcase, the browser check and this one all build. */
export const BUILT_MODEL = {
	version: 1,
	name: 'Footprint plate',
	units: 'mm',
	parameters: { width: 60, hole: 6 },
	operations: [
		{ id: 'plate', op: 'box', size: ['$width', 40, 5] },
		{ id: 'bore', op: 'cylinder', r: '$hole / 2', h: 20, segments: 48, at: [8, 0, 0] },
		{ id: 'holes', op: 'pattern.radial', of: 'bore', count: 6 },
		{ id: 'body', op: 'subtract', from: 'plate', remove: ['holes'] },
	],
	output: 'body',
};
/** Past the operation limit: refused before anything is built. */
export const REFUSED_MODEL = {
	version: 1,
	units: 'mm',
	operations: Array.from({ length: 400 }, (_, index) => ({ id: `box${index}`, op: 'box', size: [1, 1, 1] })),
	output: 'box0',
};

const MODELING = '/api/mcp/3d';
const CALLBACK = 'http://127.0.0.1:33418/callback';

/** Let a program use the modeling service for the visitor's account, and return its token. */
async function programToken(visitor: Visitor): Promise<{ token?: string; missing?: string }> {
	const { session } = visitor;
	if (!session) return { missing: 'nobody is signed in' };
	const registered = await visitor.ask(
		'/api/auth/oauth2/register',
		MCP_HOST,
		json({
			client_name: 'Footprint',
			redirect_uris: [CALLBACK],
			token_endpoint_auth_method: 'none',
			grant_types: ['authorization_code', 'refresh_token'],
			response_types: ['code'],
		}),
	);
	if (registered.status !== 201) return { missing: `registration answered ${registered.status}` };
	const { client_id: client } = JSON.parse(registered.body) as { client_id: string };
	const verifier = randomBytes(32).toString('base64url');
	const resource = `${ORIGIN}${MODELING}`;
	const request = new URLSearchParams({
		response_type: 'code',
		client_id: client,
		redirect_uri: CALLBACK,
		code_challenge: createHash('sha256').update(verifier).digest('base64url'),
		code_challenge_method: 'S256',
		scope: 'mcp:3d:use',
		state: 'footprint',
		resource,
	});
	const started = await visitor.ask(`/api/auth/oauth2/authorize?${request}`, signedInAs(session, BROWSER_CLIENT));
	const consent = new URL(started.location ?? '/', ORIGIN);
	if (consent.pathname !== '/auth/authorize') return { missing: `authorization led to ${consent.pathname}` };
	const allowed = await visitor.ask(
		`${consent.pathname}${consent.search}`,
		signedInAs(session, FORM),
		fields({ oauth_query: consent.search.slice(1), decision: 'allow' }),
	);
	const code = new URL(allowed.location ?? '/', ORIGIN).searchParams.get('code');
	if (!code) return { missing: `consent answered ${allowed.status}, no code` };
	const exchanged = await visitor.ask(
		'/api/auth/oauth2/token',
		withHeaders(FORM, { accept: 'application/json' }),
		fields({
			grant_type: 'authorization_code',
			code,
			redirect_uri: CALLBACK,
			client_id: client,
			code_verifier: verifier,
			resource,
		}),
	);
	if (exchanged.status !== 200) return { missing: `token exchange answered ${exchanged.status}` };
	return { token: (JSON.parse(exchanged.body) as { access_token: string }).access_token };
}

const askForModel = (visitor: Visitor, model: unknown, token?: string) =>
	visitor.ask(
		MODELING,
		token ? withHeaders(MCP_HOST, { authorization: `Bearer ${token}` }) : MCP_HOST,
		json({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'generate_model', arguments: { model } } }),
	);

/** The digest of the model file an answer describes, or null when none was built. */
const builtFile = (body: string) => /"glbSha256":"([\da-f]{64})"/.exec(body)?.[1] ?? null;

async function build(visitor: Visitor, token: string | undefined, model: unknown = BUILT_MODEL) {
	const answer = await askForModel(visitor, model, token);
	const file = builtFile(answer.body);
	return file ? { ...SERVED, file } : refused(`status ${answer.status}, no model built`);
}

const BUILD = 'Build a model for a program';

/** The browser half, which needs no service, is `browser-compute.ts`. */
const COMPUTE_FOR_PROGRAMS: ApplicationType = {
	name: 'compute-heavy, on the server',
	smallest: 'without-redis',
	services: ['postgres', 'mail'],
	outages: [
		{ lost: 'mail', keeps: [BUILD] },
		{ lost: 'postgres', keeps: [] },
		{ lost: 'redis', keeps: [BUILD] },
	],
	essentials(visitor) {
		let token: string | undefined;
		return [
			{
				name: 'Refuse a caller without an account',
				async use() {
					const { status, body } = await askForModel(visitor, BUILT_MODEL);
					return status === 401 && !builtFile(body) ? SERVED : refused(`status ${status}`);
				},
			},
			{
				name: 'Let a program use an account',
				async use() {
					const { session, missing } = await signInByMail(visitor, 'maker@example.test');
					visitor.session = session;
					if (!session) return refused(missing ?? 'no session');
					const granted = await programToken(visitor);
					token = granted.token;
					return token ? SERVED : refused(granted.missing ?? 'no token');
				},
			},
			{ name: BUILD, use: () => build(visitor, token) },
			{
				name: 'Refuse a model over the limits',
				async use() {
					const { status, body } = await askForModel(visitor, REFUSED_MODEL, token);
					return status === 200 && /Model refused/.test(body) ? SERVED : refused(`status ${status}`);
				},
			},
		];
	},
	probes(visitor) {
		let token: string | undefined;
		return {
			async [BUILD]() {
				token ??= (await programToken(visitor)).token;
				return build(visitor, token);
			},
		};
	},
	repeated(visitor) {
		let token: string | undefined;
		return async () => {
			token ??= (await programToken(visitor)).token;
			return build(visitor, token);
		};
	},
};

export const APPLICATION_TYPES: readonly ApplicationType[] = [
	STATIC_REFERENCE,
	AUTHENTICATED_EDITOR,
	COMPUTE_FOR_PROGRAMS,
];
