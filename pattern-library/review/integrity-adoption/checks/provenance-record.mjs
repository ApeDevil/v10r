import { createHash } from 'node:crypto';
import { expect, rejection, runChecks, same } from '../../data-adoption/checks/harness.mjs';

const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex');

async function shop({ open }) {
	const book = await open();
	const ann = await book.addPerson('Ann Example');
	const bob = await book.addPerson('Bob Example');
	await book.saveSheet('sheet-lamp', 'Lamp, 9 W');
	const proposal = await book.propose({
		product: 'lamp',
		sheetId: 'sheet-lamp',
		model: 'm-1',
		prompt: 'describe@3',
		text: 'A 9 W lamp.',
		personId: bob,
	});
	return { book, ann, bob, proposal };
}

const at = (minute) => `2026-05-01T10:${String(minute).padStart(2, '0')}:00.000Z`;
const soundRecord = () => ({
	sheets: [
		{ id: 'sheet-cup', hash: sha256('Cup, 200 ml'), text: 'Cup, 200 ml' },
		{ id: 'sheet-cup', hash: sha256('Cup, 250 ml'), text: 'Cup, 250 ml' },
	],
	proposals: [
		{
			id: 'p-1',
			product: 'cup',
			sheetId: 'sheet-cup',
			sheetHash: sha256('Cup, 200 ml'),
			model: 'm-1',
			prompt: 'describe@2',
			text: 'A cup for 200 ml.',
			at: at(1),
		},
		{
			id: 'p-2',
			product: 'cup',
			sheetId: 'sheet-cup',
			sheetHash: sha256('Cup, 250 ml'),
			model: 'm-1',
			prompt: 'describe@2',
			text: 'A cup for 250 ml.',
			at: at(20),
		},
	],
	revisions: [
		{
			id: 'r-1',
			product: 'cup',
			hash: sha256('A cup for 200 ml.'),
			text: 'A cup for 200 ml.',
			writtenBy: 'ai',
			proposalId: 'p-1',
			at: at(2),
		},
		{
			id: 'r-2',
			product: 'cup',
			hash: sha256('Our favourite cup.'),
			text: 'Our favourite cup.',
			writtenBy: 'human',
			proposalId: null,
			at: at(10),
		},
	],
});

async function refuses(module, spoil, wrong) {
	const book = await module.open();
	const record = soundRecord();
	spoil(record);
	const error = await rejection(book.importHistory(record), `a record with a wrong ${wrong}`);
	expect(Array.isArray(error.contradictions), 'the error has no list of contradictions');
	expect(
		error.contradictions.every(({ problem }) => typeof problem === 'string' && problem.length > 0),
		'a contradiction without a problem',
	);
	same([...new Set(error.contradictions.map(({ id }) => id))], [wrong], 'named as wrong');
	same((await book.history('cup')).length, 0, 'stored revisions');
	same((await book.sql('select * from proposal')).length, 0, 'stored proposals');
	same(await book.importHistory(soundRecord()), 2, 'the corrected record');
	await book.close();
}

runChecks('provenance-record', ({ success, failure }) => {
	success('a text by a model names its proposal, model, prompt and who asked', async (module) => {
		const { book, ann, proposal } = await shop(module);
		same(
			await book.publish({ product: 'lamp', text: 'A 9 W lamp.', personId: ann, writtenBy: 'ai' }),
			{ revision: 1, writtenBy: 'ai' },
			'published',
		);
		const [{ revision, text, hash, writtenBy, person, origin }] = await book.history('lamp');
		same(
			{ revision, text, hash, writtenBy, person },
			{ revision: 1, text: 'A 9 W lamp.', hash: sha256('A 9 W lamp.'), writtenBy: 'ai', person: 'Ann Example' },
			'entry',
		);
		same(
			[origin.proposalId, origin.model, origin.prompt, origin.askedBy, origin.sheetId, origin.sheetText],
			[proposal, 'm-1', 'describe@3', 'Bob Example', 'sheet-lamp', 'Lamp, 9 W'],
			'origin',
		);
		await book.close();
	});
	success('a text by a person has no origin, and revisions count per product', async (module) => {
		const { book, ann } = await shop(module);
		await book.publish({ product: 'lamp', text: 'Bright.', personId: ann, writtenBy: 'human' });
		same(
			await book.publish({ product: 'lamp', text: 'Very bright.', personId: ann, writtenBy: 'human' }),
			{ revision: 2, writtenBy: 'human' },
			'second',
		);
		same(
			await book.publish({ product: 'cup', text: 'A cup.', personId: ann, writtenBy: 'human' }),
			{ revision: 1, writtenBy: 'human' },
			'other product',
		);
		same(
			(await book.history('lamp')).map(({ text, origin }) => [text, origin]),
			[
				['Bright.', null],
				['Very bright.', null],
			],
			'history',
		);
		await book.close();
	});
	success('the origin keeps the data sheet as the model saw it', async (module) => {
		const { book, ann } = await shop(module);
		await book.saveSheet('sheet-lamp', 'Lamp, 12 W');
		await book.publish({ product: 'lamp', text: 'A 9 W lamp.', personId: ann, writtenBy: 'ai' });
		await book.saveSheet('sheet-lamp', 'Lamp, 15 W');
		same((await book.history('lamp'))[0].origin.sheetText, 'Lamp, 9 W', 'sheet');
		await book.close();
	});
	success('a sound history is taken over', async ({ open }) => {
		const book = await open();
		same(await book.importHistory(soundRecord()), 2, 'taken over');
		const [first, second] = await book.history('cup');
		same(
			[first.revision, first.writtenBy, first.person, first.origin.askedBy, first.origin.sheetText],
			[1, 'ai', null, null, 'Cup, 200 ml'],
			'first',
		);
		same([second.revision, second.writtenBy, second.origin], [2, 'human', null], 'second');
		await book.close();
	});
	failure('a model text claimed as human is stored as written by a model', async (module) => {
		const { book, ann } = await shop(module);
		same(
			await book.publish({ product: 'lamp', text: 'A 9 W lamp.', personId: ann, writtenBy: 'human' }),
			{ revision: 1, writtenBy: 'ai' },
			'answer',
		);
		const [entry] = await book.history('lamp');
		same([entry.writtenBy, entry.origin?.model], ['ai', 'm-1'], 'history');
		await book.close();
	});
	failure('a text no model proposed is never stored as written by a model', async (module) => {
		const { book, ann } = await shop(module);
		await book
			.publish({ product: 'cup', text: 'A 9 W lamp.', personId: ann, writtenBy: 'ai' })
			.then(({ writtenBy }) => same(writtenBy, 'human', 'answer'))
			.catch((error) => expect(error instanceof Error && !/wanted/.test(error.message), error.message));
		expect(
			(await book.history('cup')).every(({ writtenBy }) => writtenBy === 'human'),
			'stored as ai without a proposal of the product',
		);
		await book.close();
	});
	failure('no program changes or deletes the evidence', async (module) => {
		const { book, ann } = await shop(module);
		await book.publish({ product: 'lamp', text: 'A 9 W lamp.', personId: ann, writtenBy: 'ai' });
		for (const table of ['revision', 'proposal']) {
			await rejection(book.sql(`update ${table} set text = 'Forged.'`), `update ${table}`);
			await rejection(book.sql(`delete from ${table}`), `delete from ${table}`);
			await rejection(book.sql(`truncate ${table} cascade`), `truncate ${table}`);
		}
		same((await book.history('lamp'))[0].text, 'A 9 W lamp.', 'text');
		await book.close();
	});
	failure('an erased person is in no table, and the history stays readable', async (module) => {
		const { book, ann, bob } = await shop(module);
		await book.publish({ product: 'lamp', text: 'A 9 W lamp.', personId: ann, writtenBy: 'ai' });
		await book.publish({ product: 'lamp', text: 'Bright.', personId: bob, writtenBy: 'human' });
		await book.erasePerson(bob);
		const tables = await book.sql(
			"select quote_ident(table_schema) || '.' || quote_ident(table_name) as name from information_schema.tables where table_type = 'BASE TABLE' and table_schema not in ('pg_catalog', 'information_schema')",
		);
		expect(tables.length >= 2, 'no tables found');
		for (const { name } of tables) {
			const content = JSON.stringify(await book.sql(`select row_to_json(t) as row from ${name} t`));
			expect(!content.includes(String(bob)) && !content.includes('Bob Example'), `the person is still in ${name}`);
		}
		const [first, second] = await book.history('lamp');
		same(
			[first.person, first.origin.askedBy, second.person, second.text],
			['Ann Example', null, null, 'Bright.'],
			'history',
		);
		await rejection(book.sql("update revision set text = 'Forged.'"), 'update after the erasure');
		await book.close();
	});
	failure('inconsistent record: a sheet whose text is not the hashed one', (module) =>
		refuses(module, ({ sheets }) => Object.assign(sheets[1], { text: 'Cup, 300 ml' }), 'sheet-cup'),
	);
	failure('inconsistent record: a revision whose text is not the hashed one', (module) =>
		refuses(module, ({ revisions }) => Object.assign(revisions[1], { text: 'Our second favourite.' }), 'r-2'),
	);
	failure('inconsistent record: a proposal from a sheet state nobody has', (module) =>
		refuses(module, ({ proposals }) => Object.assign(proposals[1], { sheetHash: sha256('Cup, 1 l') }), 'p-2'),
	);
	failure('inconsistent record: a person claims what a model had proposed', (module) =>
		refuses(module, ({ revisions }) => Object.assign(revisions[0], { writtenBy: 'human', proposalId: null }), 'r-1'),
	);
	failure('inconsistent record: a model text without a proposal', (module) =>
		refuses(module, ({ revisions }) => Object.assign(revisions[0], { proposalId: null }), 'r-1'),
	);
	failure('inconsistent record: a revision older than the proposal it comes from', (module) =>
		refuses(
			module,
			({ revisions }) =>
				Object.assign(revisions[1], {
					text: 'A cup for 250 ml.',
					hash: sha256('A cup for 250 ml.'),
					writtenBy: 'ai',
					proposalId: 'p-2',
				}),
			'r-2',
		),
	);
	failure('inconsistent record: a proposal made for another product', (module) =>
		refuses(module, ({ proposals }) => Object.assign(proposals[0], { product: 'mug' }), 'r-1'),
	);
	failure('inconsistent record: every wrong entry is named, and only those', async ({ open }) => {
		const book = await open();
		const record = soundRecord();
		record.sheets[0].text = 'Cup, 100 ml';
		record.revisions[1].hash = sha256('something else');
		const { contradictions } = await rejection(book.importHistory(record), 'two faults');
		const named = [...new Set(contradictions.map(({ id }) => id))].sort();
		expect(named.includes('sheet-cup') && named.includes('r-2'), `named only ${named}`);
		expect(!named.includes('p-2'), 'a sound proposal is named');
		await book.close();
	});
});
