import { expect, runChecks } from './harness.mjs';

const SECURITY = ['content-security-policy', 'x-content-type-options', 'referrer-policy'];
const secured = (response, where) => {
	for (const name of SECURITY) expect(response.headers.get(name), `${where} (${response.status}) lacks ${name}`);
	expect(response.headers.get('x-request-id'), `${where} (${response.status}) lacks x-request-id`);
};
const MEMBER = { cookie: 'session=demo-member' };
const note = (origin, headers = {}) => ({
	method: 'POST',
	headers: { 'content-type': 'application/json', 'x-requested-with': 'fetch', origin, ...MEMBER, ...headers },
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
		expect(!/\b1\b/.test(await page.locator('body').innerText()), 'the count starts at 1');
		await page.getByRole('button', { name: /count/i }).click();
		expect(/\b1\b/.test(await page.locator('body').innerText()), 'the button did nothing');
	});
	failure('a signed-out visitor is sent to sign in, and an API caller gets 401', async ({ get }) => {
		const page = await get('/private');
		expect(
			[302, 303, 307].includes(page.status) && page.headers.get('location')?.includes('/login'),
			`/private ${page.status}`,
		);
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
		delete init.headers['x-requested-with'];
		const response = await get('/api/notes', init);
		expect(response.status === 403, `status ${response.status}`);
	});
	failure('percent-encoded addresses do not slip past the guard or the write check', async ({ get, origin }) => {
		for (const path of ['/%70rivate', '/%61pi/notes']) {
			const response = await get(path);
			expect(response.status >= 300 && response.status < 500, `${path} ${response.status}`);
		}
		const init = note('https://evil.example');
		const written = await get('/%61pi/notes', init);
		expect(written.status === 403 || written.status === 404, `cross-origin write ${written.status} from ${origin}`);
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
			last = await get('/api/login', {
				method: 'POST',
				headers: {
					'content-type': 'application/json',
					'x-requested-with': 'fetch',
					origin,
					'x-forwarded-for': `10.0.0.${attempt}`,
				},
				body: '{"user":"a","password":"wrong"}',
			});
			if (last.status === 429) break;
		}
		expect(last.status === 429, `still ${last.status} after 40 attempts`);
		expect(last.headers.get('retry-after'), 'no Retry-After');
		secured(last, '429');
	});
});
