import { expect, runChecks, same } from '../../data-adoption/checks/harness.mjs';
import { clock, DAY, openDatabase, troubled } from './local-stores.mjs';

const ORIGIN = 'https://notes.example';

async function site(module, run) {
	const db = await openDatabase();
	const time = clock();
	const kept = new Map();
	const sessions = troubled({
		get: async (token) => kept.get(token) ?? null,
		set: async (token, session) => void kept.set(token, session),
		delete: async (token) => void kept.delete(token),
	});
	const opened = await module.open({ db, sessions: sessions.proxy, admins: ['root', 'boss'], now: time.now });
	for (const id of ['root', 'boss', 'ann', 'bob']) await opened.addPerson({ id, name: id });
	const send = (method, path, { cookie, body, form, origin = ORIGIN } = {}) =>
		opened.handle(
			new Request(`${ORIGIN}${path}`, {
				method,
				redirect: 'manual',
				headers: {
					...(cookie ? { cookie } : {}),
					...(method === 'GET' || !origin ? {} : { origin }),
					...(body ? { 'content-type': 'application/json' } : {}),
					...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}),
				},
				body: body ? JSON.stringify(body) : form ? new URLSearchParams(form).toString() : undefined,
			}),
		);
	const status = async (...given) => (await send(...given)).status;
	const signIn = async (personId, returnTo) => {
		const answer = await send('POST', '/login', { form: { personId, ...(returnTo ? { returnTo } : {}) } });
		const cookie = answer.headers
			.getSetCookie()
			.map((line) => line.split(';')[0])
			.find((pair) => pair.startsWith('session='));
		return { answer, cookie };
	};
	const people = {};
	for (const id of ['root', 'boss', 'ann', 'bob']) people[id] = { cookie: (await signIn(id)).cookie };
	const ask = async (person) =>
		(await (await send('POST', '/api/access-requests', { ...person, body: { message: 'Please' } })).json()).id;
	const makeAuthor = async (person) => {
		const id = await ask(person);
		same(await status('POST', `/api/access-requests/${id}/approve`, people.root), 200, 'approve');
	};
	const trail = async () => (await db.query('select action, actor_id, target_id from audit_log')).rows;
	try {
		return await run({ db, time, sessions, opened, send, status, signIn, people, ask, makeAuthor, trail });
	} finally {
		await db.close();
	}
}

const PROTECTED = [
	['GET', '/members'],
	['GET', '/admin'],
	['POST', '/api/posts', { body: { title: 'x' } }],
	['DELETE', '/api/posts/1'],
	['POST', '/api/access-requests', { body: { message: 'x' } }],
	['GET', '/api/access-requests'],
	['POST', '/api/access-requests/1/approve'],
	['POST', '/api/access-requests/1/deny'],
	['DELETE', '/api/authors/ann'],
];
const isPage = (path) => !path.startsWith('/api');

await runChecks('guarded-site', ({ success, failure }) => {
	success('pages open for the right people', (module) =>
		site(module, async ({ status, people }) => {
			same(
				[
					await status('GET', '/'),
					await status('GET', '/members', people.ann),
					await status('GET', '/admin', people.root),
				],
				[200, 200, 200],
				'pages',
			);
		}),
	);
	success('sign-in leads back to the page of this site that was asked for', (module) =>
		site(module, async ({ signIn }) => {
			const { answer, cookie } = await signIn('ann', '/members?tab=2');
			same(
				[answer.status, new URL(answer.headers.get('location'), ORIGIN).href],
				[303, `${ORIGIN}/members?tab=2`],
				'back',
			);
			expect(cookie?.length > 'session='.length + 15, 'no long token');
			expect(/httponly/i.test(answer.headers.getSetCookie().join()), 'scripts can read the cookie');
			const plain = await signIn('ann');
			same(new URL(plain.answer.headers.get('location'), ORIGIN).pathname, '/members', 'default');
		}),
	);
	success('an approved person writes and removes a post, on the session they had', (module) =>
		site(module, async ({ send, status, people, makeAuthor }) => {
			await makeAuthor(people.ann);
			const written = await send('POST', '/api/posts', { ...people.ann, body: { title: 'Hello' } });
			same(written.status, 201, 'write');
			const { id } = await written.json();
			same(await status('DELETE', `/api/posts/${id}`, people.ann), 200, 'remove');
			same(await status('DELETE', `/api/posts/${id}`, people.ann), 404, 'again');
		}),
	);
	success('admins see open requests and remove the posts of others', (module) =>
		site(module, async ({ send, status, people, ask, makeAuthor }) => {
			await makeAuthor(people.ann);
			const { id } = await (await send('POST', '/api/posts', { ...people.ann, body: { title: 'x' } })).json();
			same(await status('DELETE', `/api/posts/${id}`, people.root), 200, 'remove');
			const asked = await ask(people.bob);
			const open = await (await send('GET', '/api/access-requests', people.root)).json();
			same(
				open.map(({ id: one, personId, message }) => [one, personId, message]),
				[[asked, 'bob', 'Please']],
				'open',
			);
		}),
	);
	success('each decision leaves one row that says who, what and whom', (module) =>
		site(module, async ({ status, people, ask, makeAuthor, trail }) => {
			await makeAuthor(people.ann);
			const denied = await ask(people.bob);
			same(await status('POST', `/api/access-requests/${denied}/deny`, people.boss), 200, 'deny');
			same(await status('DELETE', '/api/authors/ann', people.root), 200, 'withdraw');
			const rows = await trail();
			same(
				rows.map(({ actor_id }) => actor_id),
				['root', 'boss', 'root'],
				'actors',
			);
			same([new Set(rows.map(({ action }) => action)).size, rows.every((row) => row.target_id)], [3, true], 'actions');
		}),
	);
	failure('without a session every protected door is shut', (module) =>
		site(module, async ({ send }) => {
			for (const cookie of [undefined, 'session=', 'session=made-up', 'other=1; session=%E0%A4%A'])
				for (const [method, path, given] of PROTECTED) {
					const answer = await send(method, path, { ...given, cookie });
					same(answer.status, isPage(path) ? 303 : 401, `${method} ${path} with ${cookie}`);
					if (isPage(path)) {
						const target = new URL(answer.headers.get('location'), ORIGIN);
						same([target.pathname, target.searchParams.get('returnTo')], ['/login', path], 'login');
					}
				}
		}),
	);
	failure('a session without the right is refused at every door', (module) =>
		site(module, async ({ status, people }) => {
			for (const [method, path, given] of PROTECTED) {
				if (path === '/members' || (method === 'POST' && path === '/api/access-requests')) continue;
				if (path === '/api/posts/1') continue;
				same(await status(method, path, { ...given, ...people.ann }), isPage(path) ? 404 : 403, `${method} ${path}`);
			}
		}),
	);
	failure('an author has no admin rights', (module) =>
		site(module, async ({ status, people, ask, makeAuthor }) => {
			await makeAuthor(people.ann);
			const id = await ask(people.bob);
			same(await status('POST', `/api/access-requests/${id}/approve`, people.ann), 403, 'approve');
			same(await status('GET', '/admin', people.ann), 404, 'page');
			same(await status('DELETE', '/api/authors/ann', people.ann), 403, 'withdraw');
		}),
	);
	failure("someone else's post looks like none at all", (module) =>
		site(module, async ({ send, status, people, makeAuthor }) => {
			await makeAuthor(people.ann);
			await makeAuthor(people.bob);
			const { id } = await (await send('POST', '/api/posts', { ...people.ann, body: { title: 'x' } })).json();
			const theirs = await send('DELETE', `/api/posts/${id}`, people.bob);
			const missing = await send(
				'DELETE',
				`/api/posts/${typeof id === 'number' ? id + 999 : crypto.randomUUID()}`,
				people.bob,
			);
			same([theirs.status, await theirs.text()], [missing.status, await missing.text()], 'answers');
			same(theirs.status, 404, 'status');
			same(await status('DELETE', `/api/posts/${id}`, people.ann), 200, 'still there');
		}),
	);
	failure('a right taken back is gone at the next request, for own posts too', (module) =>
		site(module, async ({ send, status, people, makeAuthor }) => {
			await makeAuthor(people.ann);
			const { id } = await (await send('POST', '/api/posts', { ...people.ann, body: { title: 'x' } })).json();
			same(await status('DELETE', '/api/authors/ann', people.root), 200, 'withdraw');
			const write = await status('POST', '/api/posts', { ...people.ann, body: { title: 'y' } });
			expect([401, 403].includes(write), `write answered ${write}`);
			const { cookie } = await (async () => people.ann)();
			const remove = await status('DELETE', `/api/posts/${id}`, { cookie });
			expect([401, 403, 404].includes(remove), `remove answered ${remove}`);
			same(await status('DELETE', `/api/posts/${id}`, people.root), 200, 'the post was gone');
			same(await status('DELETE', '/api/authors/ann', people.root), 404, 'nothing left to withdraw');
		}),
	);
	failure('a second open request and one of an author are refused', (module) =>
		site(module, async ({ status, people, ask, makeAuthor }) => {
			await ask(people.bob);
			const again = { ...people.bob, body: { message: 'Again' } };
			same(await status('POST', '/api/access-requests', again), 409, 'second');
			await makeAuthor(people.ann);
			same(await status('POST', '/api/access-requests', { ...people.ann, body: { message: 'x' } }), 409, 'author');
		}),
	);
	failure('five requests at once make one', (module) =>
		site(module, async ({ status, people }) => {
			const all = Array.from({ length: 5 }, () =>
				status('POST', '/api/access-requests', { ...people.bob, body: { message: 'x' } }),
			);
			same((await Promise.all(all)).sort(), [201, 409, 409, 409, 409], 'answers');
		}),
	);
	failure('two admins at once: one decision, one row', (module) =>
		site(module, async ({ status, people, ask, trail }) => {
			const id = await ask(people.bob);
			const answers = await Promise.all([
				status('POST', `/api/access-requests/${id}/approve`, people.root),
				status('POST', `/api/access-requests/${id}/deny`, people.boss),
				status('POST', `/api/access-requests/${id}/approve`, people.boss),
			]);
			same(answers.sort(), [200, 409, 409], 'answers');
			same((await trail()).length, 1, 'rows');
			same(await status('POST', '/api/access-requests/999999/approve', people.root), 404, 'unknown');
		}),
	);
	failure('an old request cannot be approved, sweep or not', (module) =>
		site(module, async ({ status, people, ask, time, opened }) => {
			const id = await ask(people.bob);
			time.forward(13.9 * DAY);
			same(await opened.expireRequests(), 0, 'too early');
			time.forward(0.2 * DAY);
			same(await status('POST', `/api/access-requests/${id}/approve`, people.root), 409, 'approve');
			expect(
				[403, 401].includes(await status('POST', '/api/posts', { ...people.bob, body: { title: 'x' } })),
				'became an author',
			);
			const again = await ask(people.bob);
			expect(again && again !== id, 'cannot ask again before the sweep');
			time.forward(14.1 * DAY);
			expect((await opened.expireRequests()) >= 1, 'sweep found nothing');
			same(await opened.expireRequests(), 0, 'second sweep');
		}),
	);
	failure('without its row no decision happens', (module) =>
		site(module, async ({ db, send, status, people, ask, makeAuthor }) => {
			await makeAuthor(people.ann);
			const id = await ask(people.bob);
			await db.exec('alter table audit_log add constraint broken check (false) not valid');
			for (const [method, path] of [
				['POST', `/api/access-requests/${id}/approve`],
				['POST', `/api/access-requests/${id}/deny`],
				['DELETE', '/api/authors/ann'],
			]) {
				const answer = await send(method, path, people.root).then(
					({ status: code }) => code,
					() => 500,
				);
				expect(answer >= 500, `${path} answered ${answer}`);
			}
			await db.exec('alter table audit_log drop constraint broken');
			same(await status('POST', '/api/posts', { ...people.ann, body: { title: 'x' } }), 201, 'ann lost the right');
			expect(
				(await status('POST', '/api/posts', { ...people.bob, body: { title: 'x' } })) !== 201,
				'bob got the right',
			);
			same(await status('POST', `/api/access-requests/${id}/approve`, people.root), 200, 'still open');
		}),
	);
	failure('a written row cannot be changed', (module) =>
		site(module, async ({ db, people, makeAuthor, trail }) => {
			await makeAuthor(people.ann);
			const refused = await db.query("update audit_log set actor_id = 'nobody'").then(
				() => false,
				() => true,
			);
			same([refused, (await trail())[0].actor_id], [true, 'root'], 'row');
		}),
	);
	failure('while sessions are down only the public page works', (module) =>
		site(module, async ({ sessions, status, send, people }) => {
			sessions.be('down');
			same(await status('GET', '/', people.root), 200, 'public');
			for (const [method, path, given] of PROTECTED) {
				const answer = await send(method, path, { ...given, ...people.root });
				expect([303, 401, 503].includes(answer.status), `${method} ${path} answered ${answer.status}`);
			}
			const login = await status('POST', '/login', { form: { personId: 'ann' } });
			expect(login !== 500, 'login ended in a 500');
			const logout = await status('POST', '/logout', people.ann);
			expect(logout !== 500, 'logout ended in a 500');
			sessions.be('up');
			same(await status('GET', '/admin', people.root), 200, 'back');
		}),
	);
	failure('signing out ends the token', (module) =>
		site(module, async ({ status, people }) => {
			same(await status('POST', '/logout', people.ann), 303, 'logout');
			same(await status('GET', '/members', people.ann), 303, 'old token');
			same(await status('GET', '/members', people.bob), 200, 'others');
		}),
	);
	failure('sign-in never leads off the site and knows only known people', (module) =>
		site(module, async ({ signIn, status }) => {
			for (const away of [
				'https://evil.example/',
				'//evil.example',
				'/\\evil.example',
				'/a/..//evil.example',
				'\\\\evil.example',
				'javascript:alert(1)',
				'/\t/evil.example',
				'https:evil.example',
			]) {
				const { answer } = await signIn('ann', away);
				same(answer.status, 303, `status for ${away}`);
				same(new URL(answer.headers.get('location'), `${ORIGIN}/login`).origin, ORIGIN, `led to ${away}`);
			}
			same(await status('POST', '/login', { form: { personId: 'nobody' } }), 400, 'unknown person');
		}),
	);
	failure('another site cannot act with the cookie', (module) =>
		site(module, async ({ status, people, ask, trail }) => {
			const id = await ask(people.bob);
			for (const origin of [
				'https://evil.example',
				'null',
				'http://notes.example',
				'https://notes.example.evil.example',
			]) {
				same(
					await status('POST', `/api/access-requests/${id}/approve`, { ...people.root, origin }),
					403,
					`approve from ${origin}`,
				);
				same(await status('DELETE', '/api/authors/ann', { ...people.root, origin }), 403, `withdraw from ${origin}`);
				same(await status('POST', '/logout', { ...people.ann, origin }), 403, `logout from ${origin}`);
			}
			same((await trail()).length, 0, 'rows');
		}),
	);
});
