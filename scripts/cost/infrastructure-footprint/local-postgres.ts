import { readFileSync } from 'node:fs';
import { PGlite, type PGliteInterface, type Results } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite/vector';

interface Statement {
	query: string;
	params: unknown[];
}

/** Postgres in this process, answering the SQL-over-HTTP protocol of Neon's driver. */
export async function startPostgres(
	dataDirectory: string,
	searchPath: string,
): Promise<(request: Request) => Promise<Response>> {
	const client = new PGlite({ loadDataDir: new Blob([readFileSync(dataDirectory)]), extensions: { vector } });
	await client.exec(`SET search_path TO ${searchPath}`);
	const { rows: types } = await client.query<{ oid: number }>('SELECT oid FROM pg_type');
	const parsers = Object.fromEntries(types.map(({ oid }) => [oid, (value: string) => value]));
	const serializers = Object.fromEntries(types.map(({ oid }) => [oid, String]));
	const run = async ({ query, params }: Statement, on: Pick<PGliteInterface, 'query'> = client) => {
		const result: Results<unknown[]> = await on.query(query, params, {
			rowMode: 'array',
			parsers,
			serializers,
		});
		return {
			command: query.trim().split(/\s/, 1)[0].toUpperCase(),
			rowCount: result.affectedRows || result.rows.length,
			rows: result.rows,
			fields: result.fields,
		};
	};

	return async (request) => {
		const body = (await request.json()) as Statement | { queries: Statement[] };
		try {
			if (!('queries' in body)) return Response.json(await run(body));
			const results = await client.transaction(async (transaction) => {
				const answers = [];
				for (const statement of body.queries) answers.push(await run(statement, transaction));
				return answers;
			});
			return Response.json({ results });
		} catch (error) {
			const { message, code, detail, constraint } = error as Error & Record<string, string | undefined>;
			return Response.json({ message, code, detail, constraint, severity: 'ERROR' }, { status: 400 });
		}
	};
}
