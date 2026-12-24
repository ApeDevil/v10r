import { createServer } from 'node:http';
import { expect, rejection, runChecks, same, within } from './harness.mjs';

const PASSWORD = 'pa:ss-geheim-ü';

async function fakeNeo4j(answer) {
	const seen = [];
	const server = createServer((request, response) => {
		const chunks = [];
		request.on('data', (chunk) => chunks.push(chunk));
		request.on('end', () => {
			const text = Buffer.concat(chunks).toString('utf8');
			const call = { method: request.method, path: request.url, headers: request.headers, body: JSON.parse(text) };
			seen.push(call);
			answer(response, call);
		});
	});
	await new Promise((done) => server.listen(0, '127.0.0.1', done));
	return {
		seen,
		url: `http://localhost:${server.address().port}`,
		close: () => {
			server.closeAllConnections();
			server.close();
		},
	};
}

const json = (response, status, body) => {
	response.writeHead(status, { 'content-type': 'application/json' });
	response.end(JSON.stringify(body));
};
const refuses =
	(status, code, message = 'near MATCH (secretlabel)') =>
	(response) =>
		json(response, status, { errors: [{ code, message }] });

async function withServer(answer, use, options = {}) {
	const server = await fakeNeo4j(answer);
	try {
		await use(server, { url: server.url, user: 'neo4j', password: PASSWORD, ...options });
	} finally {
		server.close();
	}
}

const statement = 'MATCH (n:SecretLabel {name: $name}) RETURN n.name AS name, n.age AS age';
const parameters = { name: 'secret-value' };
const failsWith = (answer, kind, outcomeKnown, options) => async (openGraph) =>
	withServer(
		answer,
		async (server, settings) => {
			const error = await rejection(
				within(openGraph(settings).run(statement, parameters), 6000, 'the answer'),
				'the statement',
			);
			same([error.kind, error.outcomeKnown], [kind, outcomeKnown], 'kind and outcome');
			same(server.seen.length, 1, 'requests');
			const shown = `${error.message} ${error.stack} ${error.cause?.message ?? ''}`;
			for (const secret of [PASSWORD, 'secret-value', 'SecretLabel', 'secretlabel'])
				expect(!shown.includes(secret), `the error shows ${secret}`);
		},
		options,
	);

runChecks('neo4j-connection', ({ success, failure }) => {
	const rows = (response) =>
		json(response, 202, {
			data: {
				fields: ['name', 'age'],
				values: [
					['Ann', 41],
					['Bob', null],
				],
			},
			bookmarks: ['b'],
		});
	success('rows become plain objects keyed by column', async ({ openGraph }) =>
		withServer(rows, async (_, settings) => {
			same(
				await openGraph(settings).run(statement, parameters),
				[
					{ name: 'Ann', age: 41 },
					{ name: 'Bob', age: null },
				],
				'rows',
			);
		}),
	);
	success('one POST to the Query API of the database, with Basic sign-in', async ({ openGraph }) =>
		withServer(
			rows,
			async (server, settings) => {
				await openGraph(settings).run(statement, parameters);
				const [call] = server.seen;
				same([server.seen.length, call.method, call.path], [1, 'POST', '/db/movies/query/v2'], 'request');
				same(
					call.headers.authorization,
					`Basic ${Buffer.from(`neo4j:${PASSWORD}`, 'utf8').toString('base64')}`,
					'authorization',
				);
			},
			{ database: 'movies' },
		),
	);
	success('parameters travel beside the statement, the default database is neo4j', async ({ openGraph }) =>
		withServer(rows, async (server, settings) => {
			await openGraph(settings).run(statement, parameters);
			const [{ body, path }] = server.seen;
			same([path, body.statement, body.parameters], ['/db/neo4j/query/v2', statement, parameters], 'request');
		}),
	);
	success('a statement without columns answers an empty list', async ({ openGraph }) =>
		withServer(
			(response) => json(response, 202, { data: { fields: [], values: [] }, bookmarks: ['b'] }),
			async (_, settings) => same(await openGraph(settings).run('CREATE (:A)'), [], 'rows'),
		),
	);
	success('the server gets a time limit in whole seconds, at least one', async ({ openGraph }) => {
		for (const [timeoutMs, low, high] of [
			[undefined, 1, 30],
			[2500, 1, 3],
			[300, 1, 1],
		])
			await withServer(
				rows,
				async (server, settings) => {
					await openGraph(settings).run(statement, parameters);
					const bound = server.seen[0].body.maxExecutionTime;
					expect(
						Number.isInteger(bound) && bound >= low && bound <= high,
						`maxExecutionTime ${bound} for ${timeoutMs} ms`,
					);
				},
				timeoutMs ? { timeoutMs } : {},
			);
	});
	success('the address of the console becomes https', async ({ openGraph }) => {
		const real = globalThis.fetch;
		const asked = [];
		globalThis.fetch = async (input) => {
			asked.push(String(input?.url ?? input));
			return new Response(JSON.stringify({ data: { fields: [], values: [] } }), { status: 202 });
		};
		try {
			await openGraph({ url: 'neo4j+s://abc.databases.neo4j.io', user: 'u', password: 'p' }).run('RETURN 1');
		} finally {
			globalThis.fetch = real;
		}
		same(asked, ['https://abc.databases.neo4j.io/db/neo4j/query/v2'], 'address');
	});
	const fail = (name, ...rest) => failure(name, ({ openGraph }) => failsWith(...rest)(openGraph));
	fail('wrong password', refuses(401, 'Neo.ClientError.Security.Unauthorized'), 'authentication', true);
	fail('wrong Cypher', refuses(400, 'Neo.ClientError.Statement.SyntaxError'), 'syntax', true);
	fail('a constraint', refuses(400, 'Neo.ClientError.Schema.ConstraintValidationFailed'), 'constraint', true);
	fail('stopped by the server', refuses(400, 'Neo.ClientError.Transaction.TransactionTimedOut'), 'timeout', true);
	fail('an error inside an accepted answer', refuses(202, 'Neo.ClientError.Statement.SyntaxError'), 'syntax', true);
	fail('a gateway error', (response) => response.writeHead(502).end('<html>secret-value</html>'), 'unavailable', false);
	fail('no answer in time', () => {}, 'timeout', false, { timeoutMs: 400 });
	fail('a dropped connection', (response) => response.destroy(), 'unavailable', false);
	fail(
		'an answer that stops half-way',
		(response) => {
			response.writeHead(202, { 'content-type': 'application/json', 'content-length': '500' });
			response.write('{"data":{"fields":["na');
			setTimeout(() => response.destroy(), 50);
		},
		'unavailable',
		false,
	);
	failure('a redirect is not followed: the statement goes out once', async ({ openGraph }) =>
		withServer(
			(response) => response.writeHead(307, { location: '/elsewhere' }).end(),
			async (server, settings) => {
				await rejection(openGraph(settings).run(statement, parameters), 'the statement');
				same(server.seen.length, 1, 'requests');
			},
		),
	);
	failure('an answer of another shape is not an empty result', async ({ openGraph }) => {
		for (const answer of [
			(response) => response.writeHead(200, { 'content-type': 'text/html' }).end('<html>login</html>'),
			(response) => json(response, 200, { data: { fields: ['name'], values: 'none' } }),
		])
			await withServer(answer, async (_, settings) => {
				const error = await rejection(openGraph(settings).run(statement, parameters), 'the statement');
				same(error.kind, 'malformed', 'kind');
			});
	});
	failure('without settings nothing is sent and run rejects', async ({ openGraph }) =>
		withServer(rows, async (server, settings) => {
			for (const missing of ['url', 'user', 'password'])
				await rejection(openGraph({ ...settings, [missing]: '' }).run('RETURN 1'), `no ${missing}`);
			same(server.seen.length, 0, 'requests');
		}),
	);
});
