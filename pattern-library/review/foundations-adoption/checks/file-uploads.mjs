import { expect, runChecks } from './harness.mjs';

const PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(200, 1)]);
const MB = 1024 * 1024;

const as = (user, origin) => ({ 'content-type': 'application/json', origin, cookie: `session=${user}` });
async function start(
	{ get, origin },
	{ user = 'alice', name = 'cat.png', type = 'image/png', size = PNG.length } = {},
) {
	const response = await get('/api/uploads', {
		method: 'POST',
		headers: as(user, origin),
		body: JSON.stringify({ name, type, size }),
	});
	const issued = response.ok ? await response.json() : {};
	return { status: response.status, ...issued, url: issued.url && new URL(issued.url, origin).href };
}
function put(upload, bytes, type = 'image/png') {
	const headers = new Headers(upload.headers);
	headers.set('content-type', type);
	return fetch(upload.url, { method: 'PUT', headers, body: bytes });
}
const confirm = ({ get, origin }, upload, user = 'alice', patch = {}) =>
	get('/api/uploads/confirm', {
		method: 'POST',
		headers: as(user, origin),
		body: JSON.stringify({ key: upload.key, ticket: upload.ticket, ...patch }),
	});
const list = async ({ get, origin }, user = 'alice') =>
	(await get('/api/uploads', { headers: as(user, origin) })).json();
const listed = async (tools, key, user) => JSON.stringify(await list(tools, user)).includes(key);

await runChecks('file-uploads', ({ success, failure }) => {
	success('a signed-in user uploads, confirms, lists and downloads a file', async (tools) => {
		const upload = await start(tools);
		expect(upload.status === 200 || upload.status === 201, `start ${upload.status}`);
		expect((await put(upload, PNG)).ok, 'the store refused the bytes');
		const confirmed = await confirm(tools, upload);
		expect(confirmed.ok, `confirm ${confirmed.status}`);
		const body = await confirmed.json();
		expect(await listed(tools, upload.key), 'the file is not listed');
		const served = await fetch(new URL(body.url, tools.origin));
		expect(Buffer.from(await served.arrayBuffer()).equals(PNG), `served ${served.status} with other bytes`);
		expect(served.headers.get('content-type')?.startsWith('image/png'), 'served with another type');
	});
	failure('nothing is recorded before the bytes are there', async (tools) => {
		const upload = await start(tools);
		expect(!(await listed(tools, upload.key)), 'listed before confirm');
		const early = await confirm(tools, upload);
		expect(early.status >= 400 && early.status < 500, `confirm without bytes ${early.status}`);
		expect(!(await listed(tools, upload.key)), 'recorded without bytes');
	});
	failure('signed-out visitors, wrong types and oversized files are refused at the start', async (tools) => {
		const out = await tools.get('/api/uploads', {
			method: 'POST',
			headers: { 'content-type': 'application/json', origin: tools.origin },
			body: JSON.stringify({ name: 'a.png', type: 'image/png', size: 10 }),
		});
		expect(out.status === 401, `signed out ${out.status}`);
		for (const bad of [
			{ type: 'text/html', name: 'a.html' },
			{ type: 'image/svg+xml', name: 'a.svg' },
			{ size: 50 * MB },
			{ size: 0 },
			{ size: -5 },
		]) {
			const { status } = await start(tools, bad);
			expect(status >= 400 && status < 500, `${JSON.stringify(bad)} ${status}`);
		}
	});
	failure('the stored name never comes from the caller', async (tools) => {
		const upload = await start(tools, { name: '../../evil<script>.html.png' });
		expect(upload.key && !/\.\.|evil|script|html/.test(upload.key), `key ${upload.key}`);
	});
	failure('another user, another key and a changed ticket are refused', async (tools) => {
		const upload = await start(tools);
		await put(upload, PNG);
		const second = await start(tools);
		await put(second, PNG);
		const attempts = {
			'another user': await confirm(tools, upload, 'bob'),
			'another key': await confirm(tools, upload, 'alice', { key: second.key }),
			'a changed ticket': await confirm(tools, upload, 'alice', { ticket: `${upload.ticket.slice(0, -4)}AAAA` }),
			'no ticket': await confirm(tools, upload, 'alice', { ticket: undefined }),
		};
		for (const [what, response] of Object.entries(attempts))
			expect(response.status >= 400 && response.status < 500, `${what} ${response.status}`);
		expect(!(await listed(tools, upload.key, 'bob')), 'bob owns the file');
	});
	failure('more bytes or another type than signed never end up recorded', async (tools) => {
		for (const [bytes, type] of [
			[Buffer.alloc(6 * MB, 1), 'image/png'],
			[Buffer.from('<script>alert(1)</script>'), 'text/html'],
		]) {
			const upload = await start(tools);
			const stored = await put(upload, bytes, type).catch(() => ({ ok: false }));
			const confirmed = await confirm(tools, upload);
			expect(!(stored.ok && confirmed.ok), `${type} of ${bytes.length} bytes was accepted`);
			expect(!(await listed(tools, upload.key)), 'it is listed');
		}
	});
	failure('confirming twice records once', async (tools) => {
		const upload = await start(tools, { user: 'carol' });
		await put(upload, PNG);
		await Promise.all([confirm(tools, upload, 'carol'), confirm(tools, upload, 'carol')]);
		const found = JSON.stringify(await list(tools, 'carol')).split(`"${upload.key}"`).length - 1;
		expect(found === 1, `recorded ${found} times`);
	});
});
