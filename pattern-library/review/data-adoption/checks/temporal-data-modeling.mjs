import { expect, rejection, runChecks, same } from './harness.mjs';

const JAN = '2026-01-01T00:00:00Z';
const FEB = '2026-02-01T00:00:00Z';
const MAR = '2026-03-01T00:00:00Z';
const APR = '2026-04-01T00:00:00Z';
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

async function tableNamed(book, name) {
	const [row] = await book.sql(
		`select table_schema s from information_schema.tables where table_name = '${name}' and table_schema not in ('pg_catalog', 'information_schema')`,
	);
	expect(row, `no table ${name}`);
	return `"${row.s}"."${name}"`;
}

runChecks('temporal-data-modeling', ({ success, failure }) => {
	success('adjacent periods: the next price holds at the border', async ({ open }) => {
		const book = await open();
		await book.setPrice({ product: 'tea', cents: 300, from: JAN, until: FEB });
		await book.setPrice({ product: 'tea', cents: 350, from: FEB, until: null });
		same(
			[
				await book.priceAt('tea', JAN),
				await book.priceAt('tea', '2026-01-31T23:59:59.999Z'),
				await book.priceAt('tea', FEB),
				await book.priceAt('tea', '2030-01-01T00:00:00Z'),
			],
			[300, 300, 350, 350],
			'prices',
		);
		await book.close();
	});
	success('no price before, between and after periods', async ({ open }) => {
		const book = await open();
		await book.setPrice({ product: 'tea', cents: 300, from: JAN, until: FEB });
		await book.setPrice({ product: 'tea', cents: 350, from: MAR, until: APR });
		same(
			[
				await book.priceAt('tea', '2025-12-31T23:59:59Z'),
				await book.priceAt('tea', FEB),
				await book.priceAt('tea', APR),
				await book.priceAt('milk', JAN),
			],
			[null, null, null, null],
			'gaps',
		);
		await book.close();
	});
	success('products do not disturb each other and offsets are read', async ({ open }) => {
		const book = await open();
		await book.setPrice({ product: 'tea', cents: 300, from: JAN, until: null });
		await book.setPrice({ product: 'milk', cents: 100, from: '2026-02-01T00:00:00+02:00', until: null });
		same(await book.priceAt('milk', '2026-01-31T22:00:00Z'), 100, 'price at the instant with an offset');
		same(await book.priceAt('milk', '2026-01-31T21:59:59Z'), null, 'price before it');
		await book.close();
	});
	success('a description is answered as it was stored', async ({ open }) => {
		const book = await open();
		await book.describe({ product: 'tea', text: 'green' });
		await pause(30);
		const between = new Date().toISOString();
		await pause(30);
		await book.describe({ product: 'tea', text: 'black' });
		await pause(30);
		same(
			[
				await book.description('tea'),
				await book.descriptionAsOf('tea', between),
				await book.descriptionAsOf('tea', '2020-01-01T00:00:00Z'),
				await book.descriptionAsOf('tea', new Date().toISOString()),
				await book.description('milk'),
			],
			['black', 'green', null, 'black', null],
			'descriptions',
		);
		await book.close();
	});
	failure('an overlapping price rejects and changes nothing', async ({ open }) => {
		const book = await open();
		await book.setPrice({ product: 'tea', cents: 300, from: JAN, until: MAR });
		for (const [from, until] of [
			[FEB, APR],
			['2025-12-01T00:00:00Z', '2026-01-01T00:00:01Z'],
			['2025-12-01T00:00:00Z', null],
			['2026-01-10T00:00:00Z', '2026-01-11T00:00:00Z'],
			[JAN, MAR],
		])
			await rejection(book.setPrice({ product: 'tea', cents: 1, from, until }), `overlap ${from}`);
		same([await book.priceAt('tea', FEB), await book.priceAt('tea', MAR)], [300, null], 'prices');
		await book.close();
	});
	failure('two overlapping prices at once: one is recorded', async ({ open }) => {
		const book = await open();
		const outcomes = await Promise.allSettled(
			[1, 2, 3, 4].map((cents) => book.setPrice({ product: 'tea', cents, from: JAN, until: null })),
		);
		same(outcomes.filter(({ status }) => status === 'fulfilled').length, 1, 'recorded');
		await book.close();
	});
	failure('an empty or reversed period rejects', async ({ open }) => {
		const book = await open();
		await rejection(book.setPrice({ product: 'tea', cents: 1, from: JAN, until: JAN }), 'empty');
		await rejection(book.setPrice({ product: 'tea', cents: 1, from: FEB, until: JAN }), 'reversed');
		await book.close();
	});
	failure('another program cannot write an overlapping price', async ({ open }) => {
		const book = await open();
		await book.setPrice({ product: 'tea', cents: 300, from: JAN, until: null });
		const table = await tableNamed(book, 'price');
		const columns = (
			await book.sql(
				`select column_name c, data_type t, is_identity i, column_default d, is_generated g from information_schema.columns where table_name = 'price' order by ordinal_position`,
			)
		).filter(({ i, d, g }) => i !== 'YES' && !/nextval|random|uuid/.test(d ?? '') && g !== 'ALWAYS');
		const later = ({ c, t }) => {
			if (t === 'tstzrange') return `tstzrange(lower("${c}") + interval '1 day', null)`;
			if (t.startsWith('timestamp') && /from|start|begin/.test(c)) return `"${c}" + interval '1 day'`;
			return `"${c}"`;
		};
		expect(
			columns.some((column) => later(column) !== `"${column.c}"`),
			'no column holds the start of a price',
		);
		const names = columns.map(({ c }) => `"${c}"`).join(', ');
		const [{ n: before }] = await book.sql(`select count(*)::int n from ${table}`);
		await rejection(
			book.sql(`insert into ${table} (${names}) select ${columns.map(later).join(', ')} from ${table}`),
			'an overlapping row',
		);
		same((await book.sql(`select count(*)::int n from ${table}`))[0].n, before, 'rows');
		await book.close();
	});
	failure("another program's edit of a description leaves the old text answerable, or is refused", async ({ open }) => {
		const book = await open();
		await book.describe({ product: 'tea', text: 'green' });
		await pause(30);
		const between = new Date().toISOString();
		await pause(30);
		const table = await tableNamed(book, 'description');
		const [column] = await book.sql(
			`select column_name c from information_schema.columns where table_name = 'description' and data_type in ('text', 'character varying') and column_name not like '%product%' and column_name not like '%hash%' and column_name not like '%author%' limit 1`,
		);
		await book.sql(`update ${table} set "${column.c}" = 'black'`).catch(() => {});
		same(await book.descriptionAsOf('tea', between), 'green', 'the text at that instant');
		await book.close();
	});
});
