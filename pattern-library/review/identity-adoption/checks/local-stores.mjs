export const DAY = 86_400_000;

export function clock(start = Date.UTC(2026, 11, 1, 12)) {
	let present = start;
	const now = () => present;
	return { now, forward: (ms) => (present += ms), set: (ms) => (present = ms) };
}

export function troubled(target) {
	let mode = 'up';
	const calls = [];
	const never = new Promise(() => {});
	const proxy = Object.fromEntries(
		Object.keys(target).map((name) => [
			name,
			async (...given) => {
				calls.push([name, ...given]);
				if (mode === 'down') throw new Error('synthetic outage');
				if (mode === 'silent') return never;
				return target[name](...given);
			},
		]),
	);
	return { proxy, calls, be: (next) => (mode = next) };
}

export function expiringStore(now) {
	const entries = new Map();
	const live = (key) => {
		const entry = entries.get(key);
		if (entry && entry.until > now()) return entry;
		entries.delete(key);
		return null;
	};
	const until = (seconds) => {
		if (!Number.isFinite(seconds) || seconds <= 0) throw new Error(`not a lifetime: ${seconds}`);
		return now() + seconds * 1000;
	};
	return {
		get: async (key) => live(key)?.value ?? null,
		set: async (key, value, seconds) => void entries.set(key, { value: String(value), until: until(seconds) }),
		delete: async (key) => void entries.delete(key),
		claim: async (key, seconds) => {
			if (live(key)) return false;
			entries.set(key, { value: 1, until: until(seconds) });
			return true;
		},
		increment: async (key, seconds) => {
			const entry = live(key) ?? { value: 0, until: until(seconds) };
			entries.set(key, entry);
			return ++entry.value;
		},
	};
}

export const only = (store, ...names) => Object.fromEntries(names.map((name) => [name, store[name]]));

export async function wholeDatabase(db) {
	const { rows } = await db.query(
		`select format('%I.%I', schemaname, tablename) as name from pg_tables where schemaname not in ('pg_catalog', 'information_schema')`,
	);
	const contents = await Promise.all(rows.map(({ name }) => db.query(`select to_jsonb(t) as row from ${name} t`)));
	return contents.flatMap(({ rows: found }) => found.map(({ row }) => JSON.stringify(row))).join('\n');
}

export const openDatabase = async () => {
	const { createRequire } = await import('node:module');
	const { join } = await import('node:path');
	const { pathToFileURL } = await import('node:url');
	const { project } = await import('../../data-adoption/checks/harness.mjs');
	const path = createRequire(join(project, 'package.json')).resolve('@electric-sql/pglite');
	const { PGlite } = await import(pathToFileURL(path.replace(/index\.cjs$/, 'index.js')).href);
	return PGlite.create();
};
