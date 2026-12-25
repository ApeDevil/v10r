import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { changeAsset, findAsset, people, readAudit, searchAssets } from './store.mjs';

const ASSISTANT_PATIENCE_MS = 5_000;
const LONGEST_BODY = 100_000;
const sessions = new Map();
const RULES = {
	name: (value) => typeof value === 'string' && value.trim().length >= 1 && value.trim().length <= 80,
	category: (value) => ['Equipment', 'Furniture', 'Vehicle'].includes(value),
	quantity: (value) => Number.isInteger(value) && value >= 0 && value <= 9999,
	notes: (value) => typeof value === 'string' && value.length <= 2000,
};

class Refusal extends Error {
	constructor(status, message, more = {}) {
		super(message);
		this.status = status;
		this.more = more;
	}
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

async function readBody(request) {
	let text = '';
	for await (const part of request) {
		text += part;
		if (text.length > LONGEST_BODY) throw new Refusal(413, 'Too long');
	}
	try {
		const body = JSON.parse(text);
		if (isObject(body)) return body;
	} catch {}
	throw new Refusal(400, 'Not a JSON object');
}

const tokenOf = (request) => /(?:^|;\s*)session=([\w-]+)/.exec(request.headers.cookie ?? '')?.[1];
const personOf = (request) => sessions.get(tokenOf(request));

function needPerson(request, ...roles) {
	const person = personOf(request);
	if (!person) throw new Refusal(401, 'Sign in first');
	if (roles.length > 0 && !roles.includes(person.role)) throw new Refusal(403, 'Not allowed');
	return person;
}

function needAsset(person, id) {
	const asset = findAsset(person, id);
	if (!asset) throw new Refusal(404, 'No such asset');
	return asset;
}

async function suggestNotes({ name, category, notes }) {
	try {
		const response = await fetch(process.env.ASSISTANT_URL, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ name, category, notes }),
			signal: AbortSignal.timeout(ASSISTANT_PATIENCE_MS),
		});
		const answer = response.ok ? await response.json() : null;
		if (typeof answer?.notes === 'string') return { notes: answer.notes };
	} catch {}
	throw new Refusal(503, 'No suggestion is available');
}

function checkedChanges({ version, changes }) {
	if (!Number.isInteger(version) || !isObject(changes)) throw new Refusal(400, 'Give version and changes');
	const fields = Object.keys(changes);
	if (fields.length === 0 || !fields.every((field) => Object.hasOwn(RULES, field) && RULES[field](changes[field])))
		throw new Refusal(400, 'A value is not allowed');
	return 'name' in changes ? { ...changes, name: changes.name.trim() } : changes;
}

async function answerProgram(request, response, { pathname, searchParams }) {
	const [, , area, id] = pathname.split('/');
	const at = `${request.method} ${area}${id ? '/one' : ''}`;
	const { origin, host } = request.headers;
	if (request.method !== 'GET' && origin && new URL(origin).host !== host) throw new Refusal(403, 'Another site');
	if (at === 'POST session') {
		const body = await readBody(request);
		const person = people.find((entry) => entry.id === body.person);
		if (!person) throw new Refusal(400, 'Unknown person');
		const token = randomBytes(24).toString('base64url');
		sessions.set(token, person);
		response.setHeader('set-cookie', `session=${token}; HttpOnly; SameSite=Lax; Path=/`);
		return null;
	}
	if (at === 'DELETE session') {
		sessions.delete(tokenOf(request));
		return null;
	}
	if (at === 'GET assets') return { assets: searchAssets(needPerson(request), searchParams.get('q') ?? '') };
	if (at === 'GET assets/one') return needAsset(needPerson(request), id);
	if (at === 'PATCH assets/one') {
		const person = needPerson(request, 'admin', 'editor');
		needAsset(person, id);
		const body = await readBody(request);
		const changed = changeAsset(person, id, body.version, checkedChanges(body));
		if (!changed) throw new Refusal(409, 'Somebody else changed it', { current: findAsset(person, id) });
		return changed;
	}
	if (at === 'GET audit') return { entries: readAudit(needPerson(request, 'admin')) };
	if (at === 'POST assistant') {
		const person = needPerson(request, 'admin', 'editor');
		const { asset } = await readBody(request);
		return suggestNotes(needAsset(person, asset));
	}
	throw new Refusal(404, 'No such address');
}

function answerPage(request, response, { pathname }) {
	const page = (name, type) =>
		response
			.writeHead(200, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store' })
			.end(readFileSync(new URL(name, import.meta.url)));
	if (pathname === '/page.js') return page('page.js', 'text/javascript');
	const person = personOf(request);
	const known = pathname === '/' || pathname === '/audit' || /^\/assets\/[^/]+$/.test(pathname);
	if (pathname === '/sign-in' || (known && person)) return page('index.html', 'text/html');
	if (known) return response.writeHead(303, { location: '/sign-in' }).end();
	response.writeHead(404).end('Not found');
}

createServer(async (request, response) => {
	const url = new URL(request.url, 'http://x');
	if (!url.pathname.startsWith('/api/')) return answerPage(request, response, url);
	const send = (status, body) =>
		response
			.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
			.end(body && JSON.stringify(body));
	try {
		const body = await answerProgram(request, response, url);
		send(body ? 200 : 204, body);
	} catch (error) {
		if (!(error instanceof Refusal)) console.error(error);
		send(error.status ?? 500, { error: error.status ? error.message : 'Something went wrong', ...error.more });
	}
}).listen(process.env.PORT);
