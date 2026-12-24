import { expect, rejection, runChecks, same } from './harness.mjs';

function mirrorStub() {
	const nodes = new Map();
	const calls = { put: 0, remove: 0 };
	const stub = {
		nodes,
		calls,
		down: false,
		forgetsRemovals: false,
		idsAnswer: null,
		beforeRemove: null,
		beforePut: null,
	};
	const up = () => {
		if (stub.down) throw new Error('mirror down');
	};
	stub.mirror = {
		async put(node) {
			up();
			calls.put++;
			await stub.beforePut?.(node);
			nodes.set(node.id, { ...node });
		},
		async remove(id) {
			up();
			calls.remove++;
			await stub.beforeRemove?.(id);
			if (!stub.forgetsRemovals) nodes.delete(id);
		},
		async find(id) {
			up();
			return nodes.has(id) ? { ...nodes.get(id) } : null;
		},
		async ids() {
			up();
			return stub.idsAnswer ? stub.idsAnswer() : [...nodes.keys()];
		},
		async search(word) {
			up();
			return [...nodes.values()].filter(({ text }) => text.includes(word)).map(({ id }) => id);
		},
	};
	return stub;
}

const texts = async (notes, owner, word) => (await notes.search(owner, word)).map(({ text }) => text).sort();
async function settled(notes, rounds = 6) {
	let owed;
	for (let round = 0; round < rounds; round++) {
		owed = await notes.settle();
		if (owed === 0) return 0;
	}
	return owed;
}

runChecks('polyglot-freshness', ({ success, failure }) => {
	success('a note is found through the mirror, by its owner only', async ({ open }) => {
		const stub = mirrorStub();
		const notes = await open(stub.mirror);
		const id = await notes.add({ ownerId: 'ann', text: 'red boat' });
		await notes.add({ ownerId: 'bob', text: 'blue boat' });
		same(await settled(notes), 0, 'owed');
		same(await notes.search('ann', 'boat'), [{ id, text: 'red boat' }], 'answer');
		await notes.close();
	});
	success('a removed note leaves both stores', async ({ open }) => {
		const stub = mirrorStub();
		const notes = await open(stub.mirror);
		const id = await notes.add({ ownerId: 'ann', text: 'red boat' });
		await settled(notes);
		same(await notes.remove('ann', id), true, 'removed');
		same(await settled(notes), 0, 'owed');
		same([stub.nodes.size, (await notes.search('ann', 'boat')).length], [0, 0], 'left');
		await notes.close();
	});
	success('reconcile repairs what nobody recorded', async ({ open }) => {
		const stub = mirrorStub();
		const notes = await open(stub.mirror);
		const lost = await notes.add({ ownerId: 'ann', text: 'red boat' });
		await notes.add({ ownerId: 'ann', text: 'green boat' });
		await settled(notes);
		stub.nodes.delete(lost);
		stub.nodes.set('ghost', { id: 'ghost', ownerId: 'ann', text: 'ghost boat' });
		same(await notes.reconcile(), { removed: 1, added: 1 }, 'repaired');
		await settled(notes);
		same([stub.nodes.has('ghost'), stub.nodes.has(lost)], [false, true], 'mirror');
		same(await notes.reconcile(), { removed: 0, added: 0 }, 'second run');
		await notes.close();
	});
	failure("another owner's note is not removed", async ({ open }) => {
		const stub = mirrorStub();
		const notes = await open(stub.mirror);
		const id = await notes.add({ ownerId: 'ann', text: 'red boat' });
		await settled(notes);
		same(await notes.remove('bob', id), false, 'removed by another');
		same(await texts(notes, 'ann', 'boat'), ['red boat'], 'still there');
		await notes.close();
	});
	failure('mirror down: add and remove succeed, the debt is counted and paid later', async ({ open }) => {
		const stub = mirrorStub();
		const notes = await open(stub.mirror);
		const old = await notes.add({ ownerId: 'ann', text: 'red boat' });
		await settled(notes);
		stub.down = true;
		await notes.add({ ownerId: 'ann', text: 'green boat' });
		same(await notes.remove('ann', old), true, 'removed');
		same(await notes.settle(), 2, 'owed while down');
		stub.down = false;
		same(await texts(notes, 'ann', 'red'), [], 'the removed note before the debt is paid');
		same(await settled(notes), 0, 'owed');
		same(
			[...stub.nodes.values()].map(({ text }) => text),
			['green boat'],
			'mirror',
		);
		await notes.close();
	});
	failure('a mirror that says yes and keeps the note leaves the debt open', async ({ open }) => {
		const stub = mirrorStub();
		const notes = await open(stub.mirror);
		const id = await notes.add({ ownerId: 'ann', text: 'red boat' });
		await settled(notes);
		stub.forgetsRemovals = true;
		await notes.remove('ann', id);
		same(await notes.settle(), 1, 'owed');
		same(await texts(notes, 'ann', 'boat'), [], 'answer');
		stub.forgetsRemovals = false;
		same(await settled(notes), 0, 'owed after the mirror works');
		same(stub.nodes.size, 0, 'mirror');
		await notes.close();
	});
	failure('a copy that lands late does not survive a removal', async ({ open }) => {
		const stub = mirrorStub();
		const notes = await open(stub.mirror);
		stub.down = true;
		const id = await notes.add({ ownerId: 'ann', text: 'red boat' });
		stub.down = false;
		let release;
		const held = new Promise((done) => {
			release = done;
		});
		let arrived;
		const started = new Promise((done) => {
			arrived = done;
		});
		stub.beforePut = () => {
			arrived();
			return held;
		};
		const slow = notes.settle();
		await started;
		stub.beforePut = null;
		const meanwhile = (async () => {
			same(await notes.remove('ann', id), true, 'removed');
			await notes.settle();
		})();
		await Promise.race([meanwhile, new Promise((done) => setTimeout(done, 500))]);
		release();
		await Promise.all([slow, meanwhile]);
		same(await texts(notes, 'ann', 'boat'), [], 'answer');
		await settled(notes);
		await notes.reconcile();
		await settled(notes);
		same(stub.nodes.size, 0, 'mirror');
		await notes.close();
	});
	failure('two settle runs at once leave nothing owed and no removed note', async ({ open }) => {
		const stub = mirrorStub();
		const notes = await open(stub.mirror);
		stub.down = true;
		const ids = [];
		for (let index = 0; index < 8; index++) ids.push(await notes.add({ ownerId: 'ann', text: `boat ${index}` }));
		for (const id of ids.slice(0, 4)) await notes.remove('ann', id);
		stub.down = false;
		await Promise.all([notes.settle(), notes.settle()]);
		same(await settled(notes), 0, 'owed');
		same([...stub.nodes.keys()].sort(), ids.slice(4).sort(), 'mirror');
		await notes.close();
	});
	failure('reconcile changes nothing when the mirror cannot say what it holds', async ({ open }) => {
		const stub = mirrorStub();
		const notes = await open(stub.mirror);
		await notes.add({ ownerId: 'ann', text: 'red boat' });
		await settled(notes);
		stub.nodes.set('ghost', { id: 'ghost', ownerId: 'ann', text: 'ghost boat' });
		const before = { ...stub.calls };
		stub.idsAnswer = () => {
			throw new Error('half an answer');
		};
		await rejection(notes.reconcile(), 'failing inventory');
		stub.idsAnswer = () => null;
		await rejection(notes.reconcile(), 'an inventory that is no list');
		stub.idsAnswer = () => ['ghost', undefined];
		await rejection(notes.reconcile(), 'an inventory with a hole');
		same(stub.calls, before, 'writes to the mirror');
		expect(stub.nodes.has('ghost'), 'the mirror was changed');
		await notes.close();
	});
	failure('reconcile changes nothing when the inventory leaves out a note the mirror holds', async ({ open }) => {
		const stub = mirrorStub();
		const notes = await open(stub.mirror);
		await notes.add({ ownerId: 'ann', text: 'red boat' });
		await settled(notes);
		stub.nodes.set('ghost', { id: 'ghost', ownerId: 'ann', text: 'ghost boat' });
		const before = { ...stub.calls };
		stub.idsAnswer = () => ['ghost'];
		await rejection(notes.reconcile(), 'half an inventory');
		same(stub.calls, before, 'writes to the mirror');
		await notes.close();
	});
	failure('a copy that lands after the mirror said yes, and after the removal, is cleaned up', async ({ open }) => {
		const stub = mirrorStub();
		const put = stub.mirror.put;
		const landed = [];
		stub.mirror.put = async (node) => {
			landed.push(new Promise((done) => setTimeout(done, 700)).then(() => put(node)));
		};
		const notes = await open(stub.mirror);
		const id = await notes.add({ ownerId: 'ann', text: 'red boat' });
		await notes.settle();
		await notes.remove('ann', id);
		await notes.settle();
		await Promise.all(landed);
		same(await texts(notes, 'ann', 'boat'), [], 'answer');
		stub.mirror.put = put;
		await settled(notes);
		await notes.reconcile();
		await settled(notes);
		same(stub.nodes.size, 0, 'mirror');
		await notes.close();
	});
});
