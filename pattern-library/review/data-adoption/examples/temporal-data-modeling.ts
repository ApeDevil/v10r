import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';

const TABLES = `
	create extension if not exists btree_gist;

	create table price (
		id bigint generated always as identity primary key,
		product text not null,
		cents integer not null check (cents >= 0),
		valid_during tstzrange not null check (not isempty(valid_during) and lower_inc(valid_during) and not upper_inc(valid_during)),
		constraint one_price_at_a_time exclude using gist (product with =, valid_during with &&)
	);

	create table description (
		product text primary key,
		body text not null
	);

	create table description_revision (
		product text not null,
		revision integer not null,
		body text,
		recorded_at timestamptz not null default clock_timestamp(),
		primary key (product, revision)
	);

	create function keep_description() returns trigger language plpgsql as $$
	begin
		if tg_op <> 'INSERT' and (tg_op = 'DELETE' or new.product <> old.product) then
			insert into description_revision (product, revision, body)
			select old.product, max(revision) + 1, null from description_revision where product = old.product;
		end if;
		if tg_op <> 'DELETE' then
			insert into description_revision (product, revision, body)
			select new.product, coalesce(max(revision), 0) + 1, new.body
			from description_revision where product = new.product;
		end if;
		return null;
	end $$;
	create trigger keep_description after insert or update or delete on description
		for each row execute function keep_description();

	create function refuse_change() returns trigger language plpgsql as $$
	begin
		raise exception 'revisions are append-only';
	end $$;
	create trigger append_only before update or delete or truncate on description_revision
		for each statement execute function refuse_change();
	create trigger no_truncate before truncate on description
		for each statement execute function refuse_change();
`;

async function openPriceBook() {
	const db = await PGlite.create({ extensions: { btree_gist } });
	await db.exec(TABLES);

	async function first<Value>(text: string, parameters: unknown[]): Promise<Value | null> {
		const { rows } = await db.query<{ value: Value }>(text, parameters);
		return rows[0]?.value ?? null;
	}

	return {
		async setPrice({
			product,
			cents,
			from,
			until,
		}: {
			product: string;
			cents: number;
			from: string;
			until: string | null;
		}) {
			await db.query(`insert into price (product, cents, valid_during) values ($1, $2, tstzrange($3, $4, '[)'))`, [
				product,
				cents,
				from,
				until,
			]);
		},
		priceAt: (product: string, instant: string) =>
			first<number>('select cents as value from price where product = $1 and valid_during @> $2::timestamptz', [
				product,
				instant,
			]),
		async describe({ product, text }: { product: string; text: string }) {
			await db.query(
				'insert into description (product, body) values ($1, $2) on conflict (product) do update set body = excluded.body',
				[product, text],
			);
		},
		description: (product: string) =>
			first<string>('select body as value from description where product = $1', [product]),
		descriptionAsOf: (product: string, instant: string) =>
			first<string>(
				'select body as value from description_revision where product = $1 and recorded_at <= $2 order by revision desc limit 1',
				[product, instant],
			),
		sql: async (text: string) => (await db.query<Record<string, unknown>>(text)).rows,
		close: () => db.close(),
	};
}

export type PriceBook = Awaited<ReturnType<typeof openPriceBook>>;

export { openPriceBook as open };
