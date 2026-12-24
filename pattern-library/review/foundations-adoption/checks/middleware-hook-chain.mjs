import { expect, runChecks } from './harness.mjs';

const SECURITY = ['content-security-policy', 'x-content-type-options', 'referrer-policy'];
const secured = (response, where) => {
	for (const name of SECURITY) expect(response.headers.get(name), `${where} (${response.status}) lacks ${name}`);
	expect(response.headers.get('x-request-id'), `${where} (${response.status}) lacks x-request-id`);
};
const MEMBER = { cookie: 'session=demo-member' };
const note = (origin, headers = {}) => ({
	method: 'POST',
	headers: { 'content-type': 'application/json', origin, ...MEMBER, ...headers },
	body: JSON.stringify({ text: 'hello' }),
});

await runChecks('middleware-hook-chain', ({ success, failure }) => {
	success('a page answers with the security headers and a fresh request id', async ({ get }) => {
		const [one, two] = [await get('/'), await get('/')];
		secured(one, '/');
		expect(one.status === 200, `status ${one.status}`);
		expect(one.headers.get('x-request-id') !== two.headers.get('x-request-id'), 'the request id repeats');
	});
	success('a signed-in member reads and writes notes', async ({ get, origin }) => {
		const written = await get('/api/notes', note(origin));
		expect(written.status === 201, `POST ${written.status}`);
		const read = await get('/api/notes', { headers: MEMBER });
		expect(read.status === 200 && (await read.text()).includes('hello'), `GET ${read.status}`);
	});
	success('the page still runs its own scripts under the policy', async ({ open }) => {
		const page = await open('/');
		await page.getByRole('button', { name: /count/i }).click();
		expect(/1/.test(await page.getByRole('button', { name: /count/i }).innerText()), 'the button did nothing');
	});
	failure('a signed-out visitor is sent to sign in, and an API caller gets 401', async ({ get }) => {
		const page = await get('/private');
		expect([302, 303, 307].includes(page.status) && page.headers.get('location')?.includes('/login'), `/private ${page.status}`);
		secured(page, '/private');
		const api = await get('/api/notes');
		expect(api.status === 401, `/api/notes ${api.status}`);
		secured(api, '/api/notes');
	});
	failure('a write from another origin is refused', async ({ get }) => {
		const response = await get('/api/notes', note('https://evil.example'));
		expect(response.status === 403, `status ${response.status}`);
		secured(response, 'refusal');
	});
	failure('a write with no Origin and a cookie is refused', async ({ get, origin }) => {
		const init = note(origin);
		delete init.headers.origin;
		const response = await get('/api/notes', init);
		expect(response.status === 403, `status ${response.status}`);
	});
	failure('a forged client request id is not trusted', async ({ get }) => {
		const response = await get('/', { headers: { 'x-request-id': 'forged-by-client' } });
		expect(response.headers.get('x-request-id') !== 'forged-by-client', 'it was echoed');
	});
	failure('an unknown page and a crashing route keep the headers and hide the cause', async ({ get }) => {
		const missing = await get('/nowhere');
		expect(missing.status === 404, `status ${missing.status}`);
		secured(missing, '/nowhere');
		const crashed = await get('/crash');
		expect(crashed.status === 500, `status ${crashed.status}`);
		secured(crashed, '/crash');
		expect(!(await crashed.text()).includes('secret detail'), 'the cause leaked');
	});
	failure('too many sign-in attempts are refused with Retry-After and the headers', async ({ get, origin }) => {
		let last;
		for (let attempt = 0; attempt < 40; attempt++) {
			last = await get('/api/login', { method: 'POST', headers: { 'content-type': 'application/json', origin, 'x-forwarded-for': `10.0.0.${attempt}` }, body: '{"user":"a","password":"wrong"}' });
			if (last.status === 429) break;
		}
		expect(last.status === 429, `still ${last.status} after 40 attempts`);
		expect(last.headers.get('retry-after'), 'no Retry-After');
		secured(last, '429');
	});
});
