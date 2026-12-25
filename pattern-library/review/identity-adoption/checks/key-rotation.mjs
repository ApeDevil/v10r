import { createCipheriv, randomBytes } from 'node:crypto';
import { expect, rejection, runChecks, same } from '../../data-adoption/checks/harness.mjs';
import { clock, openDatabase, wholeDatabase } from './local-stores.mjs';

const [OLD, NEW, LOST] = Array.from({ length: 3 }, () => randomBytes(32).toString('hex'));
const SECRET = 'smtp-Passwörd-📮-7731';

function sealedBefore(secret, key) {
	const nonce = randomBytes(12);
	const cipher = createCipheriv('aes-256-gcm', Buffer.from(key, 'hex'), nonce);
	const text = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final(), cipher.getAuthTag()]);
	return `${nonce.toString('base64')}:${text.toString('base64')}`;
}

async function project(module, run) {
	const db = await openDatabase();
	await db.exec(
		'create table credential (owner text, name text, sealed text not null, updated_at timestamptz not null, primary key (owner, name))',
	);
	const time = clock();
	const open = (current, ...previous) => module.open({ db, keys: { current, previous }, now: time.now });
	const insert = (owner, name, secret, key) =>
		db.query('insert into credential values ($1, $2, $3, $4)', [
			owner,
			name,
			sealedBefore(secret, key),
			new Date(time.now()),
		]);
	const rows = async () =>
		(await db.query('select owner, name, sealed, updated_at from credential order by 1, 2')).rows;
	try {
		return await run({ db, time, open, insert, rows });
	} finally {
		await db.close();
	}
}

await runChecks('key-rotation', ({ success, failure }) => {
	success('what was saved is read, overwritten and listed', (module) =>
		project(module, async ({ open, time }) => {
			const vault = await open(NEW);
			await vault.save('ann', 'smtp', SECRET);
			same(await vault.read('ann', 'smtp'), { status: 'ready', secret: SECRET }, 'read');
			same(await vault.read('ann', 'other'), { status: 'none' }, 'none');
			same(await vault.read('bob', 'smtp'), { status: 'none' }, 'other owner');
			time.forward(5000);
			await vault.save('ann', 'smtp', '');
			same(await vault.read('ann', 'smtp'), { status: 'ready', secret: '' }, 'empty secret');
			same(await vault.list('ann'), [{ name: 'smtp', status: 'ready', updatedAt: time.now() }], 'list');
		}),
	);
	success('older rows open, with the current and with a previous key', (module) =>
		project(module, async ({ open, insert }) => {
			await insert('ann', 'a', SECRET, OLD);
			await insert('ann', 'b', SECRET, NEW);
			const vault = await open(NEW, OLD);
			for (const name of ['a', 'b']) same(await vault.read('ann', name), { status: 'ready', secret: SECRET }, name);
		}),
	);
	success('after a rotation the previous key can go', (module) =>
		project(module, async ({ open, insert, rows, time }) => {
			await insert('ann', 'oldest', SECRET, OLD);
			await (await open(OLD)).save('bob', 'mail', 'second');
			const before = await rows();
			time.forward(60_000);
			const vault = await open(NEW, LOST, OLD);
			await vault.save('cy', 'new', 'third');
			same(await vault.rotate(), { moved: 2, unreadable: 0 }, 'first run');
			same(await vault.rotate(), { moved: 0, unreadable: 0 }, 'second run');
			const alone = await open(NEW);
			same(await alone.read('ann', 'oldest'), { status: 'ready', secret: SECRET }, 'oldest');
			same(await alone.read('bob', 'mail'), { status: 'ready', secret: 'second' }, 'mail');
			const after = await rows();
			for (const [n, row] of before.entries()) {
				same(+after[n].updated_at, +row.updated_at, 'updated_at');
				expect(after[n].sealed !== row.sealed, 'not sealed again');
			}
		}),
	);
	success('older rows under the current key say so after a rotation', (module) =>
		project(module, async ({ open, insert }) => {
			await insert('ann', 'a', SECRET, NEW);
			const vault = await open(NEW, OLD);
			await vault.rotate();
			same((await vault.rotate()).moved, 0, 'second run');
			same(await (await open(NEW)).read('ann', 'a'), { status: 'ready', secret: SECRET }, 'read');
		}),
	);
	failure('what no key opens stays as it is and is counted', (module) =>
		project(module, async ({ db, open, insert, rows }) => {
			await insert('ann', 'gone', SECRET, LOST);
			await (await open(LOST)).save('ann', 'gone-too', SECRET);
			await insert('ann', 'fine', SECRET, OLD);
			await db.query("insert into credential values ('ann', 'junk', 'not sealed at all', now())");
			const before = (await rows()).filter(({ name }) => name !== 'fine');
			const vault = await open(NEW, OLD);
			same(await vault.rotate(), { moved: 1, unreadable: 3 }, 'rotate');
			same(
				(await rows()).filter(({ name }) => name !== 'fine'),
				before,
				'rows',
			);
			same(await vault.read('ann', 'gone'), { status: 'unreadable' }, 'read');
			same(
				(await vault.list('ann')).map(({ name, status }) => [name, status]).sort(),
				[
					['fine', 'ready'],
					['gone', 'unreadable'],
					['gone-too', 'unreadable'],
					['junk', 'unreadable'],
				],
				'list',
			);
			same((await (await open(NEW, LOST)).read('ann', 'gone-too')).status, 'ready', 'with the key back');
		}),
	);
	failure('a previous key dropped too early is a status, not an exception', (module) =>
		project(module, async ({ open }) => {
			await (await open(OLD)).save('ann', 'a', SECRET);
			same(await (await open(NEW)).read('ann', 'a'), { status: 'unreadable' }, 'dropped');
			same((await (await open(NEW, OLD)).read('ann', 'a')).status, 'ready', 'back');
		}),
	);
	failure('a secret saved during a rotation is never lost', (module) =>
		project(module, async ({ open }) => {
			const before = await open(OLD);
			const names = Array.from({ length: 40 }, (_, n) => `n${n}`);
			for (const name of names) await before.save('ann', name, 'old');
			const [vault, other] = [await open(NEW, OLD), await open(NEW, OLD)];
			const saving = (async () => {
				for (const name of [...names].reverse()) await other.save('ann', name, `fresh ${name}`);
			})();
			await Promise.all([vault.rotate(), other.rotate(), saving]);
			const alone = await open(NEW);
			for (const name of names) same(await alone.read('ann', name), { status: 'ready', secret: `fresh ${name}` }, name);
		}),
	);
	failure('a secret saved between reading and writing back is never lost', (module) =>
		project(module, async ({ db, open }) => {
			await (await open(OLD)).save('ann', 'a', 'old');
			const other = await open(NEW, OLD);
			let saved = null;
			const watched = (target) =>
				new Proxy(target, {
					get(from, property) {
						const value = Reflect.get(from, property);
						if (typeof value !== 'function') return value;
						if (property === 'transaction') return (run) => from.transaction((tx) => run(watched(tx)));
						if (property !== 'query') return value.bind(from);
						return async (...given) => {
							const answer = await from.query(...given);
							if (!saved && /select/i.test(given[0]) && /credential/i.test(given[0]) && answer.rows.length > 0) {
								saved = other.save('ann', 'a', 'fresh');
								if (from === db) await saved;
							}
							return answer;
						};
					},
				});
			const vault = await module.open({ db: watched(db), keys: { current: NEW, previous: [OLD] }, now: Date.now });
			await vault.rotate();
			await saved;
			same(await (await open(NEW)).read('ann', 'a'), { status: 'ready', secret: 'fresh' }, 'secret');
		}),
	);
	failure('a sealed text copied to another row does not open there', (module) =>
		project(module, async ({ db, open }) => {
			const vault = await open(NEW, OLD);
			await vault.save('ann', 'smtp', SECRET);
			await vault.save('eve', 'smtp', 'mine');
			await vault.save('ann', 'other', 'mine');
			await db.exec(
				"update credential set sealed = (select sealed from credential where owner = 'ann' and name = 'smtp')",
			);
			for (const [owner, name] of [
				['eve', 'smtp'],
				['ann', 'other'],
			])
				same(await vault.read(owner, name), { status: 'unreadable' }, `${owner}/${name}`);
			same((await vault.read('ann', 'smtp')).status, 'ready', 'own row');
			same(await vault.rotate(), { moved: 0, unreadable: 2 }, 'rotate');
		}),
	);
	failure('a changed sealed text does not open', (module) =>
		project(module, async ({ db, open, insert }) => {
			const vault = await open(NEW, OLD);
			await vault.save('ann', 'a', SECRET);
			await insert('ann', 'b', SECRET, OLD);
			const { rows } = await db.query('select name, sealed from credential');
			for (const { name, sealed } of rows) {
				const at = sealed.length - 6;
				const changed = sealed.slice(0, at) + (sealed[at] === 'A' ? 'B' : 'A') + sealed.slice(at + 1);
				await db.query('update credential set sealed = $1 where name = $2', [changed, name]);
				same(await vault.read('ann', name), { status: 'unreadable' }, name);
			}
		}),
	);
	failure('bad keys are refused at the start', (module) =>
		project(module, async ({ open }) => {
			await open(NEW, OLD);
			for (const [label, ...keys] of [
				['short', NEW.slice(2)],
				['not hex', `zz${NEW.slice(2)}`],
				['zeros', '0'.repeat(64)],
				['empty', ''],
				['twice', NEW, NEW],
				['twice, other case', NEW, NEW.toUpperCase()],
				['bad previous', NEW, 'abc'],
			]) {
				const { message } = await rejection((async () => open(...keys))(), label);
				for (const key of keys.filter((one) => one.length > 10))
					expect(!message.includes(key), `${label}: key in the message`);
			}
		}),
	);
	failure('equal secrets look different and nothing stored gives one away', (module) =>
		project(module, async ({ db, open, rows }) => {
			const vault = await open(NEW, OLD);
			await vault.save('ann', 'a', SECRET);
			await vault.save('ann', 'b', SECRET);
			const [a, b] = await rows();
			expect(a.sealed !== b.sealed, 'equal texts');
			const stored = `${await wholeDatabase(db)}${JSON.stringify(await vault.list('ann'))}`.toLowerCase();
			for (const text of [
				SECRET,
				Buffer.from(SECRET).toString('base64'),
				NEW,
				OLD,
				Buffer.from(NEW, 'hex').toString('base64'),
			])
				expect(!stored.includes(text.toLowerCase()), 'secret or key found');
		}),
	);
});
