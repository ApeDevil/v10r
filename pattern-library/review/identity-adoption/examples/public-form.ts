import { type Challenge, createChallenge, type Solution, solveChallenge, verifySolution } from 'altcha-lib';
import { deriveKey } from 'altcha-lib/algorithms/pbkdf2';

interface Store {
	claim(key: string, seconds: number): Promise<boolean>;
	increment(key: string, seconds: number): Promise<number>;
}

interface Options {
	secret: string;
	store: Store;
	deliver(message: string): Promise<void>;
	log(line: string): void;
	solutionSeconds: number;
	minFillMs: number;
	limit: { max: number; seconds: number };
}

interface Submission {
	ip: string;
	fields: Record<string, string>;
	solution?: string;
}

const STORE_WAIT_MS = 400;
const PREFIX = '00';
const TRAP = 'bookmark';

export async function solve(challenge: unknown): Promise<string> {
	const drawn = challenge as Challenge;
	const solution = await solveChallenge({ challenge: drawn, deriveKey });
	return JSON.stringify({ challenge: drawn, solution });
}

function parseSolution(text: string): { challenge: Challenge; solution: Solution } | null {
	try {
		const { challenge, solution } = JSON.parse(text);
		return typeof solution.derivedKey === 'string' && typeof challenge.parameters.nonce === 'string'
			? { challenge, solution }
			: null;
	} catch {
		return null;
	}
}

function localStore(): Store {
	const entries = new Map<string, { count: number; until: number }>();
	const increment = async (key: string, seconds: number) => {
		const now = Date.now();
		for (const [old, { until }] of entries) if (until <= now) entries.delete(old);
		const entry = entries.get(key) ?? { count: 0, until: now + seconds * 1000 };
		entries.set(key, entry);
		return ++entry.count;
	};
	return { increment, claim: async (key, seconds) => (await increment(key, seconds)) === 1 };
}

function answered<T>(work: () => Promise<T>): Promise<T | null> {
	const { promise, resolve } = Promise.withResolvers<null>();
	const timer = setTimeout(() => resolve(null), STORE_WAIT_MS);
	return Promise.race([work().catch(() => null), promise]).finally(() => clearTimeout(timer));
}

async function openPublicForm({ secret, store, deliver, log, solutionSeconds, minFillMs, limit }: Options) {
	const local = localStore();
	const refuse = (status: 400 | 403 | 429, layer: string, retryAfter?: number) => {
		log(JSON.stringify({ event: 'form_refused', layer, status }));
		return { status, ...(retryAfter ? { retryAfter } : {}) };
	};

	async function attempts(ip: string): Promise<number> {
		const key = `form:attempts:${ip}`;
		const [here, everywhere] = await Promise.all([
			local.increment(key, limit.seconds),
			answered(() => store.increment(key, limit.seconds)),
		]);
		return everywhere ?? here;
	}

	async function claim(nonce: string): Promise<boolean> {
		const key = `form:solution:${nonce}`;
		const seconds = solutionSeconds + 60;
		if (!(await local.claim(key, seconds))) return false;
		return (await answered(() => store.claim(key, seconds))) ?? true;
	}

	return {
		async start() {
			const challenge = await createChallenge({
				algorithm: 'PBKDF2/SHA-256',
				cost: 10_000,
				deriveKey,
				keyPrefix: PREFIX,
				hmacSignatureSecret: secret,
				data: { startedAt: Date.now(), until: Date.now() + solutionSeconds * 1000 },
			});
			return { challenge: challenge as unknown, hidden: {} as Record<string, string>, trap: TRAP };
		},
		async submit({ ip, fields, solution }: Submission) {
			if ((await attempts(ip)) > limit.max) return refuse(429, 'rate-limit', limit.seconds);
			const message = fields.message?.trim();
			if (!message || !solution) return refuse(400, 'input');
			if (fields[TRAP]) return refuse(400, 'trap');
			const solved = parseSolution(solution);
			if (!solved) return refuse(403, 'solution');
			const { verified } = await verifySolution({ ...solved, deriveKey, hmacSignatureSecret: secret }).catch(() => ({
				verified: false,
			}));
			const { keyPrefix, nonce, data } = solved.challenge.parameters;
			if (!verified || keyPrefix !== PREFIX || !solved.solution.derivedKey.startsWith(PREFIX))
				return refuse(403, 'solution');
			if (!(Number(data?.until) > Date.now())) return refuse(403, 'solution');
			if (!(Date.now() - Number(data?.startedAt) >= minFillMs)) return refuse(400, 'too-fast');
			if (!(await claim(nonce))) return refuse(403, 'solution');
			await deliver(fields.message);
			return { status: 202 as const };
		},
	};
}

export { openPublicForm as open };
