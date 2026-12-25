import { execFile } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

const here = import.meta.dirname;
const workspace = resolve(process.argv[2] ?? '.');
const only = process.argv[3];
const run = promisify(execFile);
const AT_ONCE = 4;

const FAULTS = {
	'outside-tools': {
		"the partner's hint lets a tool run": [
			'if (tool.acceptance.read_only) return send',
			'if (tool.acceptance.read_only || tool.input) return send',
		],
		'every listed tool is offered': [
			'one.partner === partner.id && one.name === tool.name && one.fingerprint === tool.fingerprint,',
			'one.partner === partner.id,',
		],
		'the version is not compared': [' && one.fingerprint === tool.fingerprint,', ','],
		'hints are not part of the version': ['annotations ?? null, ', ''],
		'the input is not part of the version': ['description, inputSchema, annotations', 'description, annotations'],
		'approval does not look at the tool again': [
			'const allowed = tool && tool.fingerprint === mine.fingerprint && !problem(tool, mine.args);',
			'const allowed = true;',
			'const tool = (await usable()).find(({ partner, name }) => partner.id === mine.partner && name === mine.name);',
			'const tool = { partner: partners.find(({ id: known }) => known === mine.partner) as Partner, name: mine.name };',
		],
		'two servers may both send': [
			'set claimed = true where id::text = $1 and not claimed and',
			'set claimed = true where id::text = $1 and',
		],
		'a lost answer counts as failed': [
			"return { status: 'unknown' };\n\t\t}\n\t}\n\n\tconst refused",
			"return { status: 'failed', reason: 'no answer' };\n\t\t}\n\t}\n\n\tconst refused",
		],
		'a lost answer is sent for again': [
			'const answer = await client.request(request, { timeout: WAIT_MS });',
			'const answer = await client.request(request, { timeout: WAIT_MS }).catch(() => client.request(request, { timeout: WAIT_MS }));',
		],
		'an error counts as success': ['if (answer.isError)', 'if (false)'],
		'one good address is enough': ['!addresses.every(allowed)', '!addresses.some(allowed)'],
		'private addresses pass': ['isPublic(address) ||', 'isIP(address) > 0 ||'],
		'the port is not compared': ['entry.address === address && entry.port === port', 'entry.address === address'],
		'an address in the url is not checked': [
			'if (!addresses[0] ||',
			'if (isIP(host)) return host;\n\t\tif (!addresses[0] ||',
		],
		'the name is looked up a second time': ['return addresses[0];', 'return (await resolve(host))[0] as string;'],
		'redirects are followed': [
			"answer.destroy();\n\t\t\t\treject(new Error('redirects are not followed'));",
			"answer.destroy();\n\t\t\t\tconst next = new URL(answer.headers.location ?? '', url);\n\t\t\t\tconnectTo(next, next.hostname, init).then(resolve, reject);",
		],
		'names are only cleaned': ['_${digest([partner, name]).slice(0, 10)}`', '`'],
		'a secret may leave': ["if (holds(args, hidden)) return 'arguments contain a secret';", ''],
		'closed fields may leave': [
			"if (fields && Object.keys(args).some((field) => !fields.includes(field))) return 'a field may not leave';",
			'',
		],
		'the shape is not checked': [
			"return fits(args) ? null : 'arguments do not fit the schema';",
			'fits(args);\n\t\t\treturn null;',
		],
		'the secret comes back': ['hidden.reduce((left, secret) => left.replaceAll(secret, HIDDEN), text)', 'text'],
		'the text is cut before it is cleaned': [
			"const text = clean(\n\t\t\t\t\tparts.map((part) => (part.type === 'text' ? part.text : `[${part.type}]`)).join('\\n'),\n\t\t\t\t).slice(0, MAX_TEXT);",
			"const text = clean(\n\t\t\t\t\tparts.map((part) => (part.type === 'text' ? part.text : `[${part.type}]`)).join('\\n').slice(0, MAX_TEXT),\n\t\t\t\t);",
		],
		'a proposal never ends': ['now() - APPROVAL_MS', '0 * now()'],
		'every partner gets the same token': [
			'partner.secret === undefined ? undefined : secrets[partner.secret]',
			"secrets[partner.secret ?? 'WEATHER_TOKEN']",
		],
		'one silent partner stops the list': [
			'return Promise.race([withPartner(partner, listed), late.promise])',
			'return Promise.race([withPartner(partner, listed), new Promise<never>(() => {})])',
			'const WAIT_MS = 5_000;',
			'const WAIT_MS = 30_000;',
		],
	},
	'connected-apps': {
		'the body is read first': [
			'const caller = await admit(request);',
			"if (request.method === 'POST' && (await request.clone().json().catch(() => null)) === null) return json(400, {});\n\t\tconst caller = await admit(request);",
		],
		'initialize is open': [
			'const caller = await admit(request);',
			'if ((await request.clone().text()).includes(\'"initialize"\')) return json(200, {});\n\t\tconst caller = await admit(request);',
		],
		'the audience is not checked': ['audience: resource,', ''],
		'the issuer is not checked': ['issuer,\n\t\t\t\taudience', 'audience'],
		'a token without an end is fine': [
			"requiredClaims: ['sub', 'client_id', 'exp'],",
			"requiredClaims: ['sub', 'client_id'],",
		],
		'the end is not looked at': [
			'currentDate: new Date(now()),',
			'currentDate: new Date(now()),\n\t\t\t\tclockTolerance: 100_000,',
		],
		'the scope is compared in part': ['if (!scopes.includes(SCOPE))', "if (!scopes.join(' ').includes(SCOPE))"],
		'a missing scope answers 401': [
			"return challenge(403, 'insufficient_scope');",
			"return challenge(401, 'insufficient_scope');",
		],
		'the grant is not looked at': ['return rows.length > 0 ? caller', 'return rows.length >= 0 ? caller'],
		'the scope of the grant is not looked at': ['and $3 = any(g.scopes)', 'and ($3 = any(g.scopes) or true)'],
		'a ban is not looked at': [' and not p.banned', ''],
		'the grant is remembered for a while': [
			'async function admit(request: Request): Promise<Caller | Response> {',
			"const seen = new Map<string, Caller>();\n\tasync function admit(request: Request): Promise<Caller | Response> {\n\t\tconst header = request.headers.get('authorization') ?? '';\n\t\tconst before = seen.get(header);\n\t\tif (before) return before;\n\t\tconst found = await admitNow(request);\n\t\tif (!(found instanceof Response)) seen.set(header, found);\n\t\treturn found;\n\t}\n\n\tasync function admitNow(request: Request): Promise<Caller | Response> {",
		],
		'the keys are fetched once': [
			'const current = await inTime(keys());',
			'const current = await (first ??= inTime(keys()));',
			'async function verified(',
			'let first: Promise<{ keys: JsonWebKey[] }> | undefined;\n\tasync function verified(',
		],
		'an outage of the keys is a bad token': [
			'const current = await inTime(keys());',
			'const current = await inTime(keys()).catch(() => ({ keys: [] }));',
		],
		'an outage of the database lets in': [
			'[caller.personId, caller.clientId, SCOPE],\n\t\t\t),\n\t\t);',
			'[caller.personId, caller.clientId, SCOPE],\n\t\t\t),\n\t\t).catch(() => ({ rows: [1] }));',
		],
		'a silent database is waited for': ['const WAIT_MS = 2_000;', 'const WAIT_MS = 60_000;'],
		'the way to the metadata is missing': ['`resource_metadata="${origin}${METADATA_PATH}"`, ', ''],
		'revoke leaves the refresh tokens': [
			"'delete from refresh_token where person_id = $1 and client_id = $2 returning 1'",
			"'select 1 from refresh_token where false and person_id = $1 and client_id = $2'",
		],
		'revoke is two steps': [
			'return db.transaction(async (tx) => {',
			'return (async (tx: PGlite) => {',
			'return grant.rows.length + tokens.rows.length > 0;\n\t\t\t});',
			'return grant.rows.length + tokens.rows.length > 0;\n\t\t\t})(db);',
		],
		'the allowance belongs to the client': [
			'const refusal = await countedCall(caller.personId);',
			"const refusal = caller.clientId === 'c-17' ? null : await countedCall(caller.personId);",
		],
		'each server counts by itself': [
			'if ((rows[0]?.calls ?? 1) <= CALLS_PER_MINUTE) return null;',
			'mine.set(`${personId} ${minute}`, (mine.get(`${personId} ${minute}`) ?? 0) + 1);\n\t\tif ((mine.get(`${personId} ${minute}`) ?? rows.length) <= CALLS_PER_MINUTE) return null;',
			'async function countedCall(',
			'const mine = new Map<string, number>();\n\tasync function countedCall(',
		],
		'a known name counts as verified': [
			'if (!URL.canParse(clientId)) return null;',
			"if (clientId === 'claude.ai') return clientId;\n\tif (!URL.canParse(clientId)) return null;",
		],
		'http proves a domain': ["protocol === 'https:' && ", ''],
		'names are printed as they come': [".replace(/[\\p{Cc}\\p{Cf}\\p{Zl}\\p{Zp}]/gu, '')", ''],
		'the header is logged': [
			"error: error ?? 'no_token' }));",
			"error: error ?? 'no_token', header }));",
			'function challenge(status: 401 | 403,',
			"let header = '';\n\tfunction challenge(status: 401 | 403,",
			'const payload = await verified(token);',
			'header = token;\n\t\tconst payload = await verified(token);',
		],
		'the token in the address counts': [
			"exec(request.headers.get('authorization') ?? '')",
			"exec(request.headers.get('authorization') ?? `Bearer ${new URL(request.url).searchParams.get('access_token') ?? ''}`)",
		],
		'all notes are listed': [
			"'select id, text from note where person_id = $1 order by id', [personId]",
			"'select id, text from note where $1 <> id order by id', [personId]",
		],
	},
	'screen-actions': {
		'nobody looks again': [
			"return shown ? { outcome: 'completed' }",
			"return shown || true ? { outcome: 'completed' }",
		],
		'a closed panel is assumed': [
			"return gone ? { outcome: 'completed' }",
			"return gone || true ? { outcome: 'completed' }",
		],
		'a hanging action is waited for': ['const SCREEN_WAIT_MS = 2_000;', 'const SCREEN_WAIT_MS = 60_000;'],
		'a thrown error ends the turn': [
			'const settled = act(call).catch(',
			'const settled = act(call);\n\t\tvoid Promise.resolve().catch(',
		],
		'unsaved work is closed': ['if (panel.unsaved)', 'if (panel.unsaved && !panel)'],
		'every action is offered': [
			'(actions.includes(name) && turn.screenActions < MAX_SCREEN_ACTIONS)',
			'turn.screenActions < MAX_SCREEN_ACTIONS',
		],
		'a call that was not offered is sent': ['if (!action || !mayOffer(turn, actions)(name))', 'if (!action)'],
		'the input is not checked': ['if (!fits(action.fields, input)) step', 'if (!action.fields) step'],
		'the screen decides about data': [
			"waits === 'screen' && ids.has(callId)",
			'waits !== null && ids.has(callId)',
			'step.result = JSON.stringify({ outcome, detail });',
			"step.result = JSON.stringify({ outcome, detail });\n\t\t\t\t\tif (step.name === 'rename_document') await db.query('update document set title = $2 where id = $1', [(step.input as { id: string }).id, (step.input as { title: string }).title]);",
		],
		'renaming asks nobody': [
			"if (rows.length > 0) step.waits = 'person';",
			"if (rows.length > 0) {\n\t\t\t\tawait db.query('update document set title = $2 where id = $1', [input.id, input.title]);\n\t\t\t\tstep.result = 'renamed';\n\t\t\t}",
		],
		'the owner is not asked': [
			"'select 1 from document where id = $1 and owner_id = $2'",
			"'select 1 from document where id = $1 and $2::text is not null'",
		],
		'a result counts twice': [
			"if (!(await keep(conversation, version, turn))) return refused('already counted');",
			'await keep(conversation, version, turn);',
		],
		'a decision counts twice': [
			"if (!(await keep(conversation, version, turn))) return refused('already decided');",
			'await keep(conversation, version, turn);',
		],
		'anybody may answer': ['known.person_id !== personId', 'known.person_id === null'],
		'the report is not cut': ['said.detail.slice(0, MAX_DETAIL)', 'said.detail'],
		'any outcome is passed on': [
			"OUTCOMES.find((one) => one === said?.outcome) ?? 'failed'",
			"said?.outcome ?? 'failed'",
		],
		'screen actions have no end': ['turn.screenActions++;', ''],
		'questions have no end': ['if (turn.questions >= MAX_QUESTIONS)', 'if (turn.questions >= 200)'],
		'a new question keeps the old decision': [
			"if (kind === 'ask') {\n\t\t\t\tsettle(turn);",
			"if (kind === 'ask') {\n\t\t\t\tconst left = turn.steps.filter(({ waits }) => waits === 'person');\n\t\t\t\tif (left.length === 0) settle(turn);",
		],
		'declined is told as done': ["'declined by the person'", "'renamed'"],
		'the person is asked before the screen is done': [
			"const sent = turn.steps.filter(({ waits }) => waits === 'screen');",
			"const sent = turn.steps.some(({ waits }) => waits === 'person') ? [] : turn.steps.filter(({ waits }) => waits === 'screen');",
		],
		'results come in the order they ended': [
			'for (const { name, result } of turn.steps) {',
			"for (const { name, result } of turn.steps.toSorted((one, other) => Number(one.name === 'rename_document') - Number(other.name === 'rename_document'))) {",
		],
	},
};

async function score(need, project) {
	const { stdout } = await run('node', [join(here, 'checks', `${need}.mjs`), project]).catch((error) => error);
	const { passed, total, results } = JSON.parse(stdout);
	return { passed, total, failed: results.filter((result) => !result.passed).map(({ name }) => name) };
}

async function spoil({ need, fault, edits }) {
	const project = mkdtempSync(join(tmpdir(), 'fault-'));
	for (const file of ['package.json', 'tsconfig.json']) cpSync(join(workspace, file), join(project, file));
	symlinkSync(join(workspace, 'node_modules'), join(project, 'node_modules'));
	let spoiled = readFileSync(join(here, 'examples', `${need}.ts`), 'utf8');
	for (let n = 0; n < edits.length; n += 2) {
		const next = spoiled.replace(edits[n], () => edits[n + 1]);
		if (next === spoiled) throw new Error(`${need}: "${fault}" no longer applies: ${edits[n]}`);
		spoiled = next;
	}
	mkdirSync(join(project, 'src'));
	writeFileSync(join(project, 'src/index.ts'), spoiled);
	await run('npx', ['tsc', '--noCheck'], { cwd: project }).catch(({ stdout }) => {
		throw new Error(`${need}: "${fault}" does not compile: ${stdout}`);
	});
	const row = { need, fault, ...(await score(need, project)) };
	rmSync(project, { recursive: true });
	return row;
}

const waiting = Object.entries(FAULTS)
	.filter(([need]) => !only || only === need)
	.flatMap(([need, faults]) =>
		Object.entries({ none: [], ...faults }).map(([fault, edits]) => ({ need, fault, edits })),
	);
const rows = [];
await Promise.all(
	Array.from({ length: AT_ONCE }, async () => {
		for (let next = waiting.shift(); next; next = waiting.shift()) rows.push(await spoil(next));
	}),
);
console.log(JSON.stringify(rows, null, '\t'));
process.exit(rows.every(({ fault, passed, total }) => (fault === 'none') === (passed === total)) ? 0 : 1);
