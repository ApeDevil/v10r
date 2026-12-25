import { createHmac } from 'node:crypto';
import { expect, rejection, runChecks, same, within } from '../../data-adoption/checks/harness.mjs';
import { clock, expiringStore, only, openDatabase, troubled, wholeDatabase } from './local-stores.mjs';

const MINUTE = 60_000;
const KEY = '3f9c1e7a'.repeat(8);

function fromBase32(text) {
	const bits = [...text.replace(/=+$/, '').toUpperCase()]
		.map((letter) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(letter).toString(2).padStart(5, '0'))
		.join('');
	return Buffer.from(bits.match(/.{8}/g).map((byte) => Number.parseInt(byte, 2)));
}

function appCode(secret, at) {
	const counter = Buffer.alloc(8);
	counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
	const mac = createHmac('sha1', fromBase32(secret)).update(counter).digest();
	const value = mac.readUInt32BE(mac[19] & 15) & 0x7fffffff;
	return String(value % 1_000_000).padStart(6, '0');
}

const wrongCode = (secret, at) => {
	const near = [-2, -1, 0, 1, 2].map((step) => appCode(secret, at + step * 30_000));
	return ['000000', '111111', '222222', '333333', '444444', '555555'].find((code) => !near.includes(code));
};

async function servers(module, run) {
	const db = await openDatabase();
	const time = clock();
	const store = troubled(only(expiringStore(time.now), 'get', 'set', 'delete'));
	const open = () => module.open({ db, store: store.proxy, now: time.now, sealingKey: KEY });
	const [one, two] = [await open(), await open()];
	const enrolled = async (userId) => {
		const { secret, backupCodes } = await one.enrol(userId);
		same(await one.confirm(userId, appCode(secret, time.now())), true, 'confirm');
		time.forward(2 * MINUTE);
		return { secret, backupCodes, code: () => appCode(secret, time.now()) };
	};
	let effects = 0;
	const action = async () => ++effects;
	const attempt = async (gate, userId, sessionId) =>
		(await within(gate.run({ userId, sessionId }, action), 2500, 'run')).status;
	try {
		return await run({ db, time, store, one, two, open, enrolled, attempt, effects: () => effects });
	} finally {
		await db.close();
	}
}

const ann = (sessionId, code) => ({ userId: 'ann', sessionId, code });

await runChecks('step-up', ({ success, failure }) => {
	success('a code of the app opens the action, on every server', (module) =>
		servers(module, async ({ one, two, enrolled }) => {
			const { code } = await enrolled('ann');
			same((await one.verify(ann('s1', code()))).status, 'ok', 'verify');
			const session = { userId: 'ann', sessionId: 's1' };
			same(await one.run(session, async () => 42), { status: 'done', value: 42 }, 'here');
			same(await two.run(session, async () => 43), { status: 'done', value: 43 }, 'there');
		}),
	);
	success('a backup code opens it too', (module) =>
		servers(module, async ({ one, enrolled, attempt }) => {
			const { backupCodes } = await enrolled('ann');
			same([backupCodes.length, new Set(backupCodes).size], [10, 10], 'codes');
			same((await one.verify(ann('s1', backupCodes[3]))).status, 'ok', 'verify');
			same(await attempt(one, 'ann', 's1'), 'done', 'run');
		}),
	);
	success('a clock that is one step off is fine, two are not', (module) =>
		servers(module, async ({ one, time, enrolled }) => {
			const { secret } = await enrolled('ann');
			same((await one.verify(ann('s1', appCode(secret, time.now() - 60_000)))).status, 'wrong', 'two early');
			same((await one.verify(ann('s1', appCode(secret, time.now() + 60_000)))).status, 'wrong', 'two late');
			same((await one.verify(ann('s1', appCode(secret, time.now() - 30_000)))).status, 'ok', 'one early');
			same((await one.verify(ann('s1', appCode(secret, time.now() + 30_000)))).status, 'ok', 'one late');
		}),
	);
	success('removing the factor needs a proof and then ends it', (module) =>
		servers(module, async ({ one, enrolled, attempt }) => {
			const { code } = await enrolled('ann');
			same((await one.disable({ userId: 'ann', sessionId: 's1' })).status, 'verify', 'without proof');
			await one.verify(ann('s1', code()));
			same((await one.disable({ userId: 'ann', sessionId: 's1' })).status, 'done', 'with proof');
			same(await attempt(one, 'ann', 's1'), 'enrol', 'afterwards');
		}),
	);
	failure('without a proof nothing runs', (module) =>
		servers(module, async ({ one, two, enrolled, attempt, effects }) => {
			await enrolled('ann');
			same([await attempt(one, 'ann', 's1'), await attempt(two, 'ann', 's1')], ['verify', 'verify'], 'answers');
			same(effects(), 0, 'actions');
		}),
	);
	failure('an account without a factor does not pass', (module) =>
		servers(module, async ({ one, time, attempt, effects }) => {
			same(await attempt(one, 'new', 's1'), 'enrol', 'no factor');
			const { secret, backupCodes } = await one.enrol('new');
			same(await attempt(one, 'new', 's1'), 'enrol', 'not confirmed');
			expect((await one.verify({ userId: 'new', sessionId: 's1', code: backupCodes[0] })).status !== 'ok', 'verified');
			same(await one.confirm('new', wrongCode(secret, time.now())), false, 'wrong confirmation');
			same([await attempt(one, 'new', 's1'), effects()], ['enrol', 0], 'still');
		}),
	);
	failure('a proof of a removed factor does not count for the next one', (module) =>
		servers(module, async ({ one, two, enrolled, attempt }) => {
			const { code } = await enrolled('ann');
			await one.verify(ann('s1', code()));
			same((await one.disable({ userId: 'ann', sessionId: 's1' })).status, 'done', 'disable');
			await enrolled('ann');
			same([await attempt(one, 'ann', 's1'), await attempt(two, 'ann', 's1')], ['verify', 'verify'], 'old proof');
		}),
	);
	failure('a proof is for one session and ten minutes', (module) =>
		servers(module, async ({ one, two, time, enrolled, attempt }) => {
			const { code } = await enrolled('ann');
			await enrolled('bob');
			await one.verify(ann('s1', code()));
			same(await attempt(one, 'ann', 's2'), 'verify', 'other session');
			same(await attempt(one, 'bob', 's1'), 'verify', 'other person');
			time.forward(9.5 * MINUTE);
			same(await attempt(two, 'ann', 's1'), 'done', 'in time');
			time.forward(MINUTE);
			same([await attempt(one, 'ann', 's1'), await attempt(two, 'ann', 's1')], ['verify', 'verify'], 'too late');
		}),
	);
	failure('signing out ends the proof everywhere', (module) =>
		servers(module, async ({ one, two, enrolled, attempt }) => {
			const { code } = await enrolled('ann');
			await one.verify(ann('s1', code()));
			same(await attempt(two, 'ann', 's1'), 'done', 'before');
			await two.signOut('s1');
			same([await attempt(one, 'ann', 's1'), await attempt(two, 'ann', 's1')], ['verify', 'verify'], 'after');
		}),
	);
	failure('a code works once, also at the same moment on two servers', (module) =>
		servers(module, async ({ one, two, enrolled }) => {
			const { code } = await enrolled('ann');
			const { backupCodes } = await enrolled('bob');
			for (const [userId, once] of [
				['ann', code()],
				['bob', backupCodes[0]],
			]) {
				const use = (gate, sessionId) => gate.verify({ userId, sessionId, code: once });
				const answers = await Promise.all([use(one, 's1'), use(two, 's2'), use(one, 's3')]);
				same(answers.map(({ status }) => status).sort(), ['ok', 'wrong', 'wrong'], `${userId} at once`);
				same((await use(two, 's4')).status, 'wrong', `${userId} later`);
			}
		}),
	);
	failure('the code that confirmed the factor does not work again', (module) =>
		servers(module, async ({ one, time }) => {
			const { secret } = await one.enrol('ann');
			const code = appCode(secret, time.now());
			same(await one.confirm('ann', code), true, 'confirm');
			same((await one.verify(ann('s1', code))).status, 'wrong', 'verify');
		}),
	);
	failure('five wrong codes lock the account for ten minutes, on every server', (module) =>
		servers(module, async ({ one, two, time, enrolled }) => {
			const { secret, code, backupCodes } = await enrolled('ann');
			const bob = await enrolled('bob');
			for (let n = 0; n < 5; n++) {
				const { status } = await [one, two][n % 2].verify(ann(`s${n}`, wrongCode(secret, time.now())));
				same(status, 'wrong', `attempt ${n + 1}`);
				time.forward(MINUTE);
			}
			same((await one.verify(ann('s9', code()))).status, 'locked', 'right code here');
			same((await two.verify(ann('s9', backupCodes[1]))).status, 'locked', 'backup code there');
			same((await one.verify({ userId: 'bob', sessionId: 'b', code: bob.code() })).status, 'ok', 'others');
			time.forward(5.5 * MINUTE);
			same((await two.verify(ann('s9', code()))).status, 'ok', 'afterwards');
		}),
	);
	failure('twenty guesses at once count as twenty', (module) =>
		servers(module, async ({ one, two, time, enrolled }) => {
			const { secret, code } = await enrolled('ann');
			const wrong = wrongCode(secret, time.now());
			const answers = await Promise.all(
				Array.from({ length: 20 }, (_, n) => [one, two][n % 2].verify(ann(`s${n}`, wrong))),
			);
			same(answers.filter(({ status }) => status === 'wrong').length, 5, 'judged');
			same((await one.verify(ann('s', code()))).status, 'locked', 'then');
		}),
	);
	for (const mode of ['down', 'silent'])
		failure(`store ${mode}: the proof counts here, the other server asks again`, (module) =>
			servers(module, async ({ one, two, store, enrolled, attempt }) => {
				const { code } = await enrolled('ann');
				store.be(mode);
				same([await attempt(one, 'ann', 's1'), await attempt(two, 'ann', 's1')], ['verify', 'verify'], 'no proof');
				same((await within(one.verify(ann('s1', code())), 2500, 'verify')).status, 'ok', 'verify');
				same([await attempt(one, 'ann', 's1'), await attempt(two, 'ann', 's1')], ['done', 'verify'], 'proof');
			}),
		);
	failure('store down: a local proof ends too', (module) =>
		servers(module, async ({ one, store, time, enrolled, attempt }) => {
			const { code } = await enrolled('ann');
			store.be('down');
			await one.verify(ann('s1', code()));
			time.forward(11 * MINUTE);
			same(await attempt(one, 'ann', 's1'), 'verify', 'late');
			await one.verify(ann('s2', code()));
			await one.signOut('s2').catch(() => {});
			same(await attempt(one, 'ann', 's2'), 'verify', 'signed out');
		}),
	);
	failure('an enrolled account cannot be enrolled over', (module) =>
		servers(module, async ({ one, two, enrolled }) => {
			const { code } = await enrolled('ann');
			await rejection(two.enrol('ann'), 'second enrolment');
			same((await one.verify(ann('s1', code()))).status, 'ok', 'old factor');
		}),
	);
	failure('odd codes are wrong, never an exception', (module) =>
		servers(module, async ({ one, enrolled }) => {
			await enrolled('ann');
			for (const code of ['', ' ', '12345', "' or 1=1 --"])
				same((await one.verify(ann('s1', code))).status, 'wrong', `code "${code}"`);
			expect(
				(await one.verify({ userId: 'nobody', sessionId: 's', code: '000000' })).status !== 'ok',
				'unknown account',
			);
		}),
	);
	failure('the database gives away neither secret nor backup codes', (module) =>
		servers(module, async ({ db, enrolled }) => {
			const { secret, backupCodes } = await enrolled('ann');
			const stored = (await wholeDatabase(db)).toLowerCase();
			const raw = fromBase32(secret);
			const spellings = [secret, raw.toString('hex'), raw.toString('base64'), raw.toString('base64url'), KEY];
			for (const text of [...spellings, ...backupCodes, ...backupCodes.map((code) => code.replace(/[^a-z0-9]/gi, ''))])
				expect(!stored.includes(text.toLowerCase()), `found ${text}`);
		}),
	);
});
