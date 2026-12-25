import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';

interface Row {
	owner: string;
	name: string;
	sealed: string;
	updated_at: Date;
}

interface Key {
	id: string;
	bytes: Buffer;
}

function parseKey(hex: string): Key {
	if (!/^[0-9a-f]{64}$/i.test(hex) || /^0+$/.test(hex)) throw new Error('a key must be 64 random hex characters');
	const bytes = Buffer.from(hex, 'hex');
	return { id: createHash('sha256').update(bytes).digest('hex').slice(0, 8), bytes };
}

const rowLabel = (owner: string, name: string) => Buffer.from(JSON.stringify([owner, name]));

function unlock(key: Key, nonce: string, text: string, label: Buffer | null): string | null {
	try {
		const bytes = Buffer.from(text, 'base64');
		const decipher = createDecipheriv('aes-256-gcm', key.bytes, Buffer.from(nonce, 'base64'), { authTagLength: 16 });
		if (label) decipher.setAAD(label);
		decipher.setAuthTag(bytes.subarray(-16));
		return Buffer.concat([decipher.update(bytes.subarray(0, -16)), decipher.final()]).toString('utf8');
	} catch {
		return null;
	}
}

async function openVault({
	db,
	keys,
	now,
}: {
	db: PGlite;
	keys: { current: string; previous?: string[] };
	now: () => number;
}) {
	const ring = [keys.current, ...(keys.previous ?? [])].map(parseKey);
	const [current] = ring;
	if (new Set(ring.map(({ bytes }) => bytes.toString('hex'))).size !== ring.length)
		throw new Error('a key is given twice');

	function seal(owner: string, name: string, secret: string): string {
		const nonce = randomBytes(12);
		const cipher = createCipheriv('aes-256-gcm', current.bytes, nonce).setAAD(rowLabel(owner, name));
		const text = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final(), cipher.getAuthTag()]);
		return `v3:${current.id}:${nonce.toString('base64')}:${text.toString('base64')}`;
	}

	function unseal({ owner, name, sealed }: Omit<Row, 'updated_at'>): { secret: string; stale: boolean } | null {
		const parts = sealed.split(':');
		if (parts.length === 4 && parts[0] === 'v3') {
			const key = ring.find(({ id }) => id === parts[1]);
			const secret = key ? unlock(key, parts[2], parts[3], rowLabel(owner, name)) : null;
			return secret === null ? null : { secret, stale: key !== current };
		}
		if (parts.length !== 2) return null;
		for (const key of ring) {
			const secret = unlock(key, parts[0], parts[1], null);
			if (secret !== null) return { secret, stale: true };
		}
		return null;
	}

	return {
		save: async (owner: string, name: string, secret: string) =>
			void (await db.query(
				`insert into credential values ($1, $2, $3, $4)
				 on conflict (owner, name) do update set sealed = excluded.sealed, updated_at = excluded.updated_at`,
				[owner, name, seal(owner, name, secret), new Date(now())],
			)),
		async read(owner: string, name: string) {
			const { rows } = await db.query<Row>('select * from credential where owner = $1 and name = $2', [owner, name]);
			if (!rows[0]) return { status: 'none' as const };
			const opened = unseal(rows[0]);
			return opened ? { status: 'ready' as const, secret: opened.secret } : { status: 'unreadable' as const };
		},
		async list(owner: string) {
			const { rows } = await db.query<Row>('select * from credential where owner = $1 order by name', [owner]);
			return rows.map((row) => ({
				name: row.name,
				status: unseal(row) ? ('ready' as const) : ('unreadable' as const),
				updatedAt: row.updated_at.getTime(),
			}));
		},
		async rotate() {
			const { rows } = await db.query<Row>('select * from credential');
			const outcome = { moved: 0, unreadable: 0 };
			for (const { owner, name, sealed } of rows) {
				const opened = unseal({ owner, name, sealed });
				if (!opened) outcome.unreadable++;
				if (!opened?.stale) continue;
				const swapped = await db.query(
					'update credential set sealed = $1 where owner = $2 and name = $3 and sealed = $4 returning name',
					[seal(owner, name, opened.secret), owner, name, sealed],
				);
				outcome.moved += swapped.rows.length;
			}
			return outcome;
		},
	};
}

export { openVault as open };
