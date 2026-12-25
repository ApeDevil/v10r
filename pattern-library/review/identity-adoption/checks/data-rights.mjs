import { expect, runChecks, same } from '../../data-adoption/checks/harness.mjs';
import { clock, DAY, openDatabase, troubled } from './local-stores.mjs';

const SCHEMA = `
create table person (id text primary key, email text not null, password_hash text not null, created_at timestamptz not null);
create table note (id text primary key, person_id text not null references person(id) on delete cascade, text text not null);
create table upload (key text primary key, person_id text not null references person(id) on delete cascade, name text not null);
create table comment (id text primary key, author_id text not null references person(id), text text not null);
create table login (id bigserial primary key, person_id text not null references person(id) on delete cascade, ip text not null, at timestamptz not null);
create table invoice (id text primary key, person_id text references person(id), amount_cents int not null, issued_at timestamptz not null);
create table page_view (id bigserial primary key, path text not null, at timestamptz not null);`;

async function service(module, run) {
	const db = await openDatabase();
	await db.exec(SCHEMA);
	const time = clock();
	const at = (days) => new Date(time.now() - days * DAY);
	for (const id of ['ann', 'bob']) {
		await db.query('insert into person values ($1, $2, $3, $4)', [id, `${id}@example.test`, `hash-of-${id}`, at(400)]);
		await db.query('insert into note values ($1, $2, $3)', [`note-${id}`, id, `Notes of ${id}`]);
		await db.query('insert into upload values ($1, $2, $3), ($4, $2, $5)', [
			`${id}/1`,
			id,
			'cat.png',
			`${id}/2`,
			'dog.png',
		]);
		await db.query('insert into comment values ($1, $2, $3)', [`comment-${id}`, id, `Said by ${id}`]);
		await db.query('insert into login (person_id, ip, at) values ($1, $2, $3), ($1, $4, $5)', [
			id,
			'203.0.113.42',
			at(1),
			'2001:db8:aaaa:bbbb::17',
			at(2),
		]);
		await db.query('insert into invoice values ($1, $2, $3, $4)', [`invoice-${id}`, id, 1999, at(300)]);
	}
	const kept = new Set(['ann/1', 'ann/2', 'bob/1', 'bob/2']);
	let onDelete = async () => {};
	const files = troubled({
		delete: async (key) => {
			await onDelete(key);
			kept.delete(key);
		},
	});
	const rights = await module.open({ db, files: files.proxy, now: time.now });
	const count = async (table, where = 'true') =>
		Number((await db.query(`select count(*) as n from ${table} where ${where}`)).rows[0].n);
	try {
		return await run({ db, at, rights, files, kept, count, during: (work) => (onDelete = work) });
	} finally {
		await db.close();
	}
}

const PARTS = ['account', 'notes', 'uploads', 'comments', 'logins', 'invoices'];

await runChecks('data-rights', ({ success, failure }) => {
	success('the report holds everything of this person and nothing of others', (module) =>
		service(module, async ({ rights }) => {
			const report = await rights.report('ann');
			same(
				PARTS.map((part) => report[part]?.available),
				PARTS.map(() => true),
				'parts',
			);
			const text = JSON.stringify(report);
			for (const wanted of ['ann@example.test', 'Notes of ann', 'cat.png', 'dog.png', 'Said by ann', '1999'])
				expect(text.includes(wanted), `missing: ${wanted}`);
			same([report.logins.data.length, report.invoices.data.length], [2, 1], 'lists');
			expect(!/bob/.test(text), 'something of bob');
			same(await rights.report('nobody'), null, 'unknown');
		}),
	);
	success('erasing removes the person everywhere and keeps the invoice', (module) =>
		service(module, async ({ db, rights, kept, count }) => {
			same(await rights.erase('ann'), { status: 'done' }, 'status');
			same([...kept], ['bob/1', 'bob/2'], 'files');
			same(
				[
					await count('person'),
					await count('note'),
					await count('upload'),
					await count('comment'),
					await count('login'),
				],
				[1, 1, 2, 1, 2],
				'rows',
			);
			same(
				(await db.query('select id, person_id, amount_cents from invoice order by id')).rows,
				[
					{ id: 'invoice-ann', person_id: null, amount_cents: 1999 },
					{ id: 'invoice-bob', person_id: 'bob', amount_cents: 1999 },
				],
				'invoices',
			);
			same([await rights.report('ann'), await rights.erase('ann')], [null, { status: 'done' }], 'again');
		}),
	);
	success('purge removes what is too old and nothing younger', (module) =>
		service(module, async ({ db, at, rights, count }) => {
			for (const days of [89.9, 90.1, 200])
				await db.query("insert into login (person_id, ip, at) values ('ann', '203.0.113.1', $1)", [at(days)]);
			for (const days of [29.9, 30.1]) await db.query("insert into page_view (path, at) values ('/', $1)", [at(days)]);
			await db.query("insert into invoice values ('x', null, 1, $1), ('y', 'bob', 1, $2)", [at(3652.9), at(3653.1)]);
			same(
				Object.entries(await rights.purge())
					.filter(([, n]) => n > 0)
					.sort(),
				[
					['invoice', 1],
					['login', 2],
					['page_view', 1],
				],
				'purged',
			);
			same([await count('login'), await count('page_view'), await count('invoice')], [5, 1, 3], 'left');
			same(
				Object.values(await rights.purge()).filter((n) => n > 0),
				[],
				'second run',
			);
		}),
	);
	success('the periods stand in one place', (module) =>
		service(module, async () => {
			same(
				module.schedule.map(({ table, days }) => [table.replace(/^public\./, ''), days]).sort(),
				[
					['invoice', 3653],
					['login', 90],
					['page_view', 30],
				],
				'schedule',
			);
		}),
	);
	success('today every table is settled', (module) =>
		service(module, async ({ rights }) => same(await rights.uncovered(), [], 'uncovered')),
	);
	failure('no password hash, and addresses only in part', (module) =>
		service(module, async ({ rights }) => {
			const text = JSON.stringify(await rights.report('ann'));
			expect(!/hash/i.test(text), 'password hash');
			expect(text.includes('203.0.xxx.xxx'), 'address is not shortened as asked');
			expect(!text.includes('113.42') && !text.includes('bbbb') && !text.includes('::17'), 'whole address');
		}),
	);
	failure('a part that cannot be read is named, the rest is given', (module) =>
		service(module, async ({ db, rights }) => {
			await db.exec('alter table comment rename to comment_away');
			const report = await rights.report('ann');
			same(
				PARTS.map((part) => report[part].available),
				[true, true, true, false, true, true],
				'parts',
			);
			expect(!('data' in report.comments) || report.comments.data == null, 'data beside available: false');
			expect(!/relation|select/i.test(JSON.stringify(report)), 'error text');
		}),
	);
	failure('files down: the account stays, and a second call finishes', (module) =>
		service(module, async ({ rights, files, kept, count }) => {
			files.be('down');
			same(await rights.erase('ann'), { status: 'incomplete' }, 'first');
			same([await count('person', "id = 'ann'"), await count('upload', "person_id = 'ann'")], [1, 2], 'rows');
			files.be('up');
			same(await rights.erase('ann'), { status: 'done' }, 'second');
			same([...kept], ['bob/1', 'bob/2'], 'files');
		}),
	);
	failure('one file fails: its row stays findable', (module) =>
		service(module, async ({ rights, kept, count, during }) => {
			during(async (key) => {
				if (key === 'ann/2') throw new Error('synthetic failure');
			});
			same(await rights.erase('ann'), { status: 'incomplete' }, 'first');
			same([await count('person', "id = 'ann'"), await count('upload', "key = 'ann/2'")], [1, 1], 'rows');
			during(async () => {});
			same(await rights.erase('ann'), { status: 'done' }, 'second');
			same([...kept], ['bob/1', 'bob/2'], 'files');
		}),
	);
	failure('a file uploaded meanwhile is not left behind', (module) =>
		service(module, async ({ db, rights, kept, count, during }) => {
			let uploads = 0;
			during(async () => {
				if (uploads++ > 0) return;
				kept.add('ann/late');
				await db.query("insert into upload values ('ann/late', 'ann', 'late.png')");
			});
			const { status } = await rights.erase('ann');
			const orphan = kept.has('ann/late') && (await count('upload', "key = 'ann/late'")) === 0;
			expect(!orphan, `file without a row, ${status}`);
			expect(status !== 'done' || !kept.has('ann/late'), 'done with a file left');
			if (status === 'incomplete') same(await rights.erase('ann'), { status: 'done' }, 'second');
			same([...kept], ['bob/1', 'bob/2'], 'files');
		}),
	);
	failure('the database refuses the last step: nothing is half done', (module) =>
		service(module, async ({ db, rights, count }) => {
			await db.exec('create table badge (id int, person_id text not null references person(id))');
			await db.exec("insert into badge values (1, 'ann')");
			const { status } = await rights.erase('ann').catch(() => ({ status: 'incomplete' }));
			same([status, await count('person', "id = 'ann'")], ['incomplete', 1], 'account');
			same(
				[await count('comment', "author_id = 'ann'"), await count('invoice', "person_id = 'ann'")],
				[1, 1],
				'one step',
			);
			await db.exec('drop table badge');
			same(await rights.erase('ann'), { status: 'done' }, 'then');
		}),
	);
	for (const [name, statement] of [
		['diary', 'create table diary (id int, person_id text references person(id) on delete cascade)'],
		['visit', 'create table visit (id int, at timestamptz)'],
		['badge', 'create table badge (id int, holder text references person(id))'],
	])
		failure(`the alarm names a new table: ${name}`, (module) =>
			service(module, async ({ db, rights }) => {
				await db.exec(statement);
				same(
					(await rights.uncovered()).map((table) => table.replace(/^public\./, '')),
					[name],
					'uncovered',
				);
			}),
		);
});
