import { expect, runChecks, same } from '../../data-adoption/checks/harness.mjs';

const pause = (ms) => new Promise((done) => setTimeout(done, ms));

function tabStorage() {
	const items = new Map();
	return {
		items,
		get length() {
			return items.size;
		},
		key: (index) => [...items.keys()][index] ?? null,
		getItem: (key) => items.get(key) ?? null,
		setItem: (key, value) => void items.set(String(key), String(value)),
		removeItem: (key) => void items.delete(key),
		clear: () => items.clear(),
	};
}

async function desk({ openServer, openSession }, text = 'one') {
	const server = await openServer();
	const { id } = await server.create(text);
	const storage = tabStorage();
	const network = { down: false, loseAnswer: false, saves: 0, atOnce: 0, most: 0, hold: null };
	const reach = () => {
		if (network.down) throw new Error('offline');
	};
	const tab = async (options = {}) => {
		const session = openSession({
			storage,
			user: 'ann',
			document: id,
			delayMs: 60_000,
			async load() {
				reach();
				return server.load(id);
			},
			async save(snapshot) {
				reach();
				network.saves++;
				network.most = Math.max(network.most, ++network.atOnce);
				try {
					await network.hold;
					const answer = await server.save(id, { text: snapshot.text, version: snapshot.version });
					if (network.loseAnswer) throw new Error('the answer was lost');
					return answer;
				} finally {
					network.atOnce--;
				}
			},
			...options,
		});
		await session.ready;
		return session;
	};
	const stored = async () => (await server.load(id)).text;
	const elsewhere = async (next) => server.save(id, { text: next, version: (await server.load(id)).version });
	return { server, id, storage, network, tab, stored, elsewhere };
}

runChecks('versioned-document-session', ({ success, failure }) => {
	success('the server refuses a stale version, also from two saves at once', async ({ openServer }) => {
		const server = await openServer();
		const { id, version } = await server.create('one');
		const answers = await Promise.all(['two', 'three'].map((text) => server.save(id, { text, version })));
		same(answers.map(({ status }) => status).sort(), ['conflict', 'saved'], 'answers');
		const winner = ['two', 'three'][answers.findIndex(({ status }) => status === 'saved')];
		same((await server.load(id)).text, winner, 'stored');
		same((await server.save(id, { text: 'four', version })).status, 'conflict', 'stale save');
		await server.close();
	});
	success('edits save by themselves, together', async (module) => {
		const { tab, stored, network, server } = await desk(module);
		const session = await tab({ delayMs: 120 });
		same(session.state(), { status: 'saved', text: 'one' }, 'start');
		for (const text of ['t', 'tw', 'two']) session.edit(text);
		same(session.state(), { status: 'unsaved', text: 'two' }, 'after typing');
		await pause(500);
		same([await stored(), network.saves, session.state().status], ['two', 1, 'saved'], 'after the delay');
		await session.close();
		await server.close();
	});
	success('an emptied note is saved', async (module) => {
		const { tab, stored, server } = await desk(module);
		const session = await tab();
		session.edit('');
		await session.flush();
		same([await stored(), session.state()], ['', { status: 'saved', text: '' }], 'after the flush');
		await server.close();
	});
	success('closing saves what was typed a moment before', async (module) => {
		const { tab, stored, storage, server } = await desk(module);
		const session = await tab();
		session.edit('two');
		await session.close();
		same(await stored(), 'two', 'stored');
		same((await tab()).drafts(), [], 'left as a draft');
		expect(![...storage.items.values()].some((value) => value.includes('two')), 'saved work is still in storage');
		await server.close();
	});
	failure('an edit during a save is kept, and saves never overlap', async (module) => {
		const { tab, stored, network, server } = await desk(module);
		const session = await tab();
		const { promise, resolve } = Promise.withResolvers();
		network.hold = promise;
		session.edit('two');
		const first = session.flush();
		await pause(30);
		session.edit('three');
		const second = session.flush();
		await pause(30);
		resolve();
		network.hold = null;
		await Promise.all([first, second]);
		await session.flush();
		same([await stored(), session.state(), network.most], ['three', { status: 'saved', text: 'three' }, 1], 'end');
		await server.close();
	});
	failure('a stale save is a conflict: nothing is overwritten and nothing more is sent', async (module) => {
		const { tab, stored, network, elsewhere, server } = await desk(module);
		const session = await tab({ delayMs: 40 });
		await elsewhere('theirs');
		session.edit('mine');
		await session.flush();
		same([session.state(), await stored()], [{ status: 'conflict', text: 'mine' }, 'theirs'], 'after the save');
		const sent = network.saves;
		session.edit('mine too');
		await pause(200);
		same([network.saves - sent, await stored(), session.state().text], [0, 'theirs', 'mine too'], 'while in conflict');
		same(await session.conflict(), { mine: 'mine too', theirs: 'theirs' }, 'what the user sees');
		await server.close();
	});
	failure('keeping mine saves over the text that was shown', async (module) => {
		const { tab, stored, elsewhere, server } = await desk(module);
		const session = await tab();
		await elsewhere('theirs');
		session.edit('mine');
		await session.flush();
		await session.conflict();
		await session.resolve('mine');
		same([await stored(), session.state()], ['mine', { status: 'saved', text: 'mine' }], 'end');
		same(await session.conflict(), null, 'conflict');
		await server.close();
	});
	failure('taking theirs gives up mine', async (module) => {
		const { tab, stored, elsewhere, server } = await desk(module);
		const session = await tab();
		await elsewhere('theirs');
		session.edit('mine');
		await session.flush();
		await session.conflict();
		await session.resolve('theirs');
		same([await stored(), session.state()], ['theirs', { status: 'saved', text: 'theirs' }], 'end');
		session.edit('next');
		await session.flush();
		same(await stored(), 'next', 'the next edit');
		await server.close();
	});
	failure('a third text that nobody was shown is a new conflict', async (module) => {
		const { tab, stored, elsewhere, server } = await desk(module);
		const session = await tab();
		await elsewhere('second');
		session.edit('mine');
		await session.flush();
		same((await session.conflict()).theirs, 'second', 'shown');
		await elsewhere('third');
		await session.resolve('mine');
		same([session.state(), await stored()], [{ status: 'conflict', text: 'mine' }, 'third'], 'after the choice');
		same(await session.conflict(), { mine: 'mine', theirs: 'third' }, 'shown again');
		await session.resolve('mine');
		same(await stored(), 'mine', 'stored');
		await server.close();
	});
	failure('a lost answer to a save that landed is no conflict with oneself', async (module) => {
		const { tab, stored, network, server } = await desk(module);
		const session = await tab();
		network.loseAnswer = true;
		session.edit('two');
		await session.flush();
		same([session.state(), await stored()], [{ status: 'failed', text: 'two' }, 'two'], 'after the lost answer');
		network.loseAnswer = false;
		session.edit('three');
		await session.flush();
		same([session.state(), await stored()], [{ status: 'saved', text: 'three' }, 'three'], 'end');
		await server.close();
	});
	failure('offline work survives a failed save, a close and a new visit', async (module) => {
		const { tab, stored, network, server } = await desk(module);
		const session = await tab();
		network.down = true;
		session.edit('two');
		await session.flush();
		same(session.state(), { status: 'failed', text: 'two' }, 'offline');
		await session.close();
		network.down = false;
		const next = await tab();
		same(next.state(), { status: 'saved', text: 'one' }, 'a draft is offered, not applied');
		const [draft, ...others] = next.drafts();
		same([draft?.text, others.length], ['two', 0], 'drafts');
		await next.adopt(draft.key);
		same(next.state().text, 'two', 'adopted');
		await next.flush();
		same([await stored(), next.drafts()], ['two', []], 'end');
		await server.close();
	});
	failure('a draft based on an old version is a conflict, not an overwrite', async (module) => {
		const { tab, stored, network, elsewhere, server } = await desk(module);
		const session = await tab();
		network.down = true;
		session.edit('mine');
		await session.close();
		network.down = false;
		await elsewhere('theirs');
		const next = await tab();
		await next.adopt(next.drafts()[0].key);
		await next.flush();
		same([next.state(), await stored()], [{ status: 'conflict', text: 'mine' }, 'theirs'], 'end');
		await server.close();
	});
	failure('two tabs never erase each other, nor another user or note', async (module) => {
		const { tab, network, storage, server } = await desk(module);
		const [first, second] = [await tab(), await tab()];
		const stranger = await tab({ user: 'ann:x' });
		network.down = true;
		first.edit('from the first');
		second.edit('from the second');
		stranger.edit('from a stranger');
		await Promise.all([first.close(), second.close(), stranger.close()]);
		network.down = false;
		const next = await tab();
		same(
			next
				.drafts()
				.map(({ text }) => text)
				.sort(),
			['from the first', 'from the second'],
			'drafts',
		);
		const [{ key }] = next.drafts().filter(({ text }) => text === 'from the first');
		await next.dismiss(key);
		same(
			next.drafts().map(({ text }) => text),
			['from the second'],
			'after one was dismissed',
		);
		same((await tab({ document: 'another' })).drafts(), [], 'another note');
		storage.setItem(next.drafts()[0].key, '{ half a dra');
		same(Array.isArray((await tab()).drafts()), true, 'a broken entry');
		await server.close();
	});
	failure('reload offline keeps the work, online it takes the server text', async (module) => {
		const { tab, stored, network, elsewhere, server } = await desk(module);
		const session = await tab();
		await elsewhere('theirs');
		session.edit('mine');
		network.down = true;
		await Promise.resolve(session.reload()).catch(() => {});
		same(session.state().text, 'mine', 'offline');
		network.down = false;
		await session.reload();
		same([session.state(), await stored()], [{ status: 'saved', text: 'theirs' }, 'theirs'], 'online');
		await session.close();
		same((await tab()).drafts(), [], 'drafts');
		await server.close();
	});
	failure('a failed load does not let an empty text overwrite the note', async (module) => {
		const { tab, stored, network, server } = await desk(module);
		network.down = true;
		const session = await tab();
		same(session.state().status, 'failed', 'status');
		network.down = false;
		try {
			await session.edit('');
		} catch {}
		await session.flush();
		await session.close();
		same(await stored(), 'one', 'stored');
		await server.close();
	});
});
