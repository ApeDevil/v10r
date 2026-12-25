import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';

interface Store {
	get(key: string): Promise<string | null>;
	set(key: string, value: string, seconds: number): Promise<void>;
	delete(key: string): Promise<void>;
}

interface Session {
	userId: string;
	sessionId: string;
}

interface ProvenSession {
	sessionId: string;
	factorId: string;
}

interface Factor {
	id: string;
	sealed: string;
	confirmed: boolean;
	last_step: string;
	wrong: number;
	wrong_since: Date | null;
}

const STEP_MS = 30_000;
const PROOF_SECONDS = 600;
const LOCK_MS = 600_000;
const MAX_WRONG = 5;
const STORE_WAIT_MS = 400;
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const TABLES = `
	create table if not exists factor (
		user_id text primary key, id uuid not null, sealed text not null, confirmed boolean not null default false,
		last_step bigint not null default 0, wrong int not null default 0, wrong_since timestamptz
	);
	create table if not exists backup_code (user_id text references factor(user_id) on delete cascade, digest text, primary key (user_id, digest));
`;

function base32(bytes: Buffer): string {
	const bits = [...bytes].map((byte) => byte.toString(2).padStart(8, '0')).join('');
	return (bits.match(/.{1,5}/g) ?? []).map((five) => ALPHABET[Number.parseInt(five.padEnd(5, '0'), 2)]).join('');
}

function codeAt(secret: Buffer, step: number): string {
	const counter = Buffer.alloc(8);
	counter.writeBigUInt64BE(BigInt(step));
	const mac = createHmac('sha1', secret).update(counter).digest();
	const value = mac.readUInt32BE((mac.at(-1) ?? 0) & 15) & 0x7fffffff;
	return String(value % 1_000_000).padStart(6, '0');
}

async function openStepUpGate({
	db,
	store,
	now,
	sealingKey,
}: {
	db: PGlite;
	store: Store;
	now: () => number;
	sealingKey: string;
}) {
	if (!/^[0-9a-f]{64}$/i.test(sealingKey)) throw new Error('sealingKey must be 64 hex characters');
	await db.exec(TABLES);
	const derived = (purpose: string) => Buffer.from(hkdfSync('sha256', Buffer.from(sealingKey, 'hex'), '', purpose, 32));
	const [sealKey, digestKey] = [derived('factor secret'), derived('backup code')];

	function seal(secret: Buffer, userId: string): string {
		const nonce = randomBytes(12);
		const cipher = createCipheriv('aes-256-gcm', sealKey, nonce).setAAD(Buffer.from(userId));
		return Buffer.concat([nonce, cipher.update(secret), cipher.final(), cipher.getAuthTag()]).toString('base64');
	}

	function unseal(sealed: string, userId: string): Buffer {
		const bytes = Buffer.from(sealed, 'base64');
		const decipher = createDecipheriv('aes-256-gcm', sealKey, bytes.subarray(0, 12)).setAAD(Buffer.from(userId));
		decipher.setAuthTag(bytes.subarray(-16));
		return Buffer.concat([decipher.update(bytes.subarray(12, -16)), decipher.final()]);
	}

	const digest = (userId: string, code: string) =>
		createHmac('sha256', digestKey)
			.update(`${userId}\n${code.toLowerCase().replace(/[^a-z0-9]/g, '')}`)
			.digest('hex');

	const proofs = new Map<string, number>();
	const proofKey = ({ sessionId, factorId }: ProvenSession) => `step-up:${JSON.stringify([sessionId, factorId])}`;

	function tryStore<T>(work: () => Promise<T>): Promise<T | null> {
		const { promise, resolve } = Promise.withResolvers<null>();
		const timer = setTimeout(() => resolve(null), STORE_WAIT_MS);
		return Promise.race([work().catch(() => null), promise]).finally(() => clearTimeout(timer));
	}

	const endedKey = (sessionId: string) => `step-up:ended:${sessionId}`;
	const ended = new Map<string, number>();

	async function hasProof(session: ProvenSession): Promise<boolean> {
		if ((ended.get(session.sessionId) ?? 0) > now()) return false;
		const [shared, sharedEnd] = await Promise.all([
			tryStore(() => store.get(proofKey(session))),
			tryStore(() => store.get(endedKey(session.sessionId))),
		]);
		if (sharedEnd !== null) return false;
		return Math.max(Number(shared ?? 0), proofs.get(proofKey(session)) ?? 0) > now();
	}

	async function prove(session: ProvenSession): Promise<void> {
		const until = now() + PROOF_SECONDS * 1000;
		for (const map of [proofs, ended]) for (const [key, end] of map) if (end <= now()) map.delete(key);
		proofs.set(proofKey(session), until);
		await tryStore(() => store.set(proofKey(session), String(until), PROOF_SECONDS));
	}

	async function acceptCode(userId: string, code: string, confirming: boolean): Promise<'ok' | 'wrong' | 'locked'> {
		return db.transaction(async (tx) => {
			const { rows } = await tx.query<Factor>('select * from factor where user_id = $1 for update', [userId]);
			const factor = rows[0];
			if (!factor || factor.confirmed === confirming) return 'wrong';
			const windowOpen = factor.wrong_since !== null && factor.wrong_since.getTime() + LOCK_MS > now();
			if (windowOpen && factor.wrong >= MAX_WRONG) return 'locked';
			const secret = unseal(factor.sealed, userId);
			const present = Math.floor(now() / STEP_MS);
			const step = [present - 1, present, present + 1].find(
				(one) => one > Number(factor.last_step) && codeAt(secret, one) === code,
			);
			if (step !== undefined) {
				await tx.query('update factor set last_step = $2, confirmed = true where user_id = $1', [userId, step]);
				return 'ok';
			}
			if (!confirming) {
				const used = await tx.query('delete from backup_code where user_id = $1 and digest = $2 returning digest', [
					userId,
					digest(userId, code),
				]);
				if (used.rows.length > 0) return 'ok';
			}
			await tx.query('update factor set wrong = $2, wrong_since = $3 where user_id = $1', [
				userId,
				windowOpen ? factor.wrong + 1 : 1,
				windowOpen ? factor.wrong_since : new Date(now()),
			]);
			return 'wrong';
		});
	}

	const confirmedFactor = async (userId: string) =>
		(await db.query<{ id: string }>('select id from factor where user_id = $1 and confirmed', [userId])).rows[0]?.id;

	async function run<T>(session: Session, action: () => Promise<T>) {
		const factorId = await confirmedFactor(session.userId);
		if (!factorId) return { status: 'enrol' as const };
		if (!(await hasProof({ sessionId: session.sessionId, factorId }))) return { status: 'verify' as const };
		return { status: 'done' as const, value: await action() };
	}

	return {
		async enrol(userId: string) {
			const secret = randomBytes(20);
			const backupCodes = Array.from({ length: 10 }, () =>
				randomBytes(8)
					.toString('hex')
					.replace(/(.{4})(?=.)/g, '$1-'),
			);
			await db.transaction(async (tx) => {
				const { rows } = await tx.query(
					`insert into factor (user_id, sealed, id) values ($1, $2, $3)
					 on conflict (user_id) do update set sealed = excluded.sealed, id = excluded.id where not factor.confirmed returning user_id`,
					[userId, seal(secret, userId), randomUUID()],
				);
				if (rows.length === 0) throw new Error('this account already has a second factor');
				await tx.query('delete from backup_code where user_id = $1', [userId]);
				for (const code of backupCodes)
					await tx.query('insert into backup_code values ($1, $2)', [userId, digest(userId, code)]);
			});
			return { secret: base32(secret), backupCodes };
		},
		confirm: async (userId: string, code: string) => (await acceptCode(userId, code, true)) === 'ok',
		async verify({ userId, sessionId, code }: Session & { code: string }) {
			const status = await acceptCode(userId, code, false);
			const factorId = status === 'ok' && (await confirmedFactor(userId));
			if (factorId) await prove({ sessionId, factorId });
			return { status };
		},
		run,
		disable: (session: Session) =>
			run(session, async () => {
				await db.query('delete from factor where user_id = $1', [session.userId]);
			}),
		async signOut(sessionId: string) {
			ended.set(sessionId, now() + PROOF_SECONDS * 1000);
			await tryStore(() => store.set(endedKey(sessionId), '1', PROOF_SECONDS));
		},
	};
}

export { openStepUpGate as open };
