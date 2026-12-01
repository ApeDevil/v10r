/**
 * graph-transaction-timeout — the read-only verdict on release condition row 42 (D-63): the
 * Neo4j server's transaction timeout must be FINITE and AT MOST the settle margin
 * (`GRAPH_WRITE_SETTLE_MS`), with nothing overriding it. Only then does "lease end + settle margin"
 * bound a late graph write (a client abort does not stop the server transaction).
 *
 * The verdict is three-valued and `unknown` is never a pass: a missing row, an unreadable value,
 * a setting the caller may not see (`SHOW SETTINGS` needs a privilege an application user may
 * lack) all answer `unknown`. `0` disables the timeout in Neo4j, so it fails.
 *
 * The application's own requests carry no transaction timeout of their own (the Query API body
 * is `statement` + `parameters`, `graph/index.ts`), so the server setting is the one that applies.
 * Dependency-free, like `graph-write-config.ts`: the read-only check script imports it too.
 */
import { GRAPH_WRITE_SETTLE_MS } from './graph-write-config';

/** The setting's names: Neo4j 5 and the 4.x name it replaced. */
export const TRANSACTION_TIMEOUT_SETTINGS = ['db.transaction.timeout', 'dbms.transaction.timeout'] as const;

/** Read-only Cypher for the verdict (send with `accessMode: Read`). */
export const TRANSACTION_TIMEOUT_STATEMENT = `SHOW SETTINGS YIELD name, value WHERE name IN ['db.transaction.timeout', 'dbms.transaction.timeout'] RETURN name, value`;

export type TimeoutVerdict =
	| { verdict: 'pass'; timeoutMs: number; settleMs: number }
	| {
			verdict: 'fail';
			reason: 'disabled' | 'longer_than_settle_margin' | 'conflicting_values';
			timeoutMs?: number;
			settleMs: number;
	  }
	| { verdict: 'unknown'; reason: 'not_visible' | 'unparseable'; value?: string; settleMs: number };

const UNIT_MS: Record<string, number> = { ms: 1, s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 };

/**
 * A Neo4j duration setting in milliseconds: `300s`, `5m`, `1m30s`, `500ms`, a bare number of
 * seconds, or ISO-8601 (`PT5M`). Null when it is anything else.
 */
export function parseNeo4jDuration(raw: string): number | null {
	const value = raw.trim().toLowerCase();
	if (/^\d+(\.\d+)?$/.test(value)) return Number(value) * 1000;
	const iso = value.match(/^pt(?:(\d+(?:\.\d+)?)h)?(?:(\d+(?:\.\d+)?)m)?(?:(\d+(?:\.\d+)?)s)?$/);
	if (iso && value !== 'pt') {
		const [, h = '0', m = '0', s = '0'] = iso;
		return Number(h) * 3_600_000 + Number(m) * 60_000 + Number(s) * 1000;
	}
	const parts = [...value.matchAll(/(\d+(?:\.\d+)?)(ms|s|m|h|d)/g)];
	if (parts.length === 0 || parts.map((p) => p[0]).join('') !== value.replaceAll(' ', '')) return null;
	return parts.reduce((total, [, n, unit]) => total + Number(n) * UNIT_MS[unit], 0);
}

export function judgeTransactionTimeout(
	rows: readonly { name: string; value: unknown }[],
	settleMs: number = GRAPH_WRITE_SETTLE_MS,
): TimeoutVerdict {
	const relevant = rows.filter((row) => (TRANSACTION_TIMEOUT_SETTINGS as readonly string[]).includes(row.name));
	if (relevant.length === 0) return { verdict: 'unknown', reason: 'not_visible', settleMs };
	const parsed = relevant.map((row) => ({
		raw: String(row.value ?? ''),
		ms: parseNeo4jDuration(String(row.value ?? '')),
	}));
	const unreadable = parsed.find((p) => p.ms === null);
	if (unreadable) return { verdict: 'unknown', reason: 'unparseable', value: unreadable.raw, settleMs };
	const values = [...new Set(parsed.map((p) => p.ms as number))];
	if (values.length > 1) return { verdict: 'fail', reason: 'conflicting_values', settleMs };
	const timeoutMs = values[0];
	if (timeoutMs === 0) return { verdict: 'fail', reason: 'disabled', timeoutMs, settleMs };
	if (timeoutMs > settleMs) return { verdict: 'fail', reason: 'longer_than_settle_margin', timeoutMs, settleMs };
	return { verdict: 'pass', timeoutMs, settleMs };
}
