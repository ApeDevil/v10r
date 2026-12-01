import { describe, expect, it } from 'vitest';
import { judgeTransactionTimeout, parseNeo4jDuration } from './graph-transaction-timeout';
import { GRAPH_WRITE_SETTLE_MS } from './graph-write-config';

const row = (value: unknown, name = 'db.transaction.timeout') => [{ name, value }];

describe('parseNeo4jDuration', () => {
	it.each([
		['300s', 300_000],
		['5m', 300_000],
		['1m30s', 90_000],
		['500ms', 500],
		['0s', 0],
		['0', 0],
		['PT5M', 300_000],
		['PT1H', 3_600_000],
		['1h', 3_600_000],
	])('%s → %d ms', (raw, ms) => expect(parseNeo4jDuration(raw)).toBe(ms));

	it.each(['', 'forever', '5 minutes', 'PT', '5x', '-1s'])('%s is unreadable', (raw) => {
		expect(parseNeo4jDuration(raw)).toBeNull();
	});
});

describe('judgeTransactionTimeout (release condition row 42)', () => {
	it('passes a finite timeout at or below the settle margin', () => {
		expect(judgeTransactionTimeout(row('5m'))).toMatchObject({ verdict: 'pass', timeoutMs: GRAPH_WRITE_SETTLE_MS });
		expect(judgeTransactionTimeout(row('30s')).verdict).toBe('pass');
	});

	it('fails a disabled timeout (0 means none in Neo4j)', () => {
		expect(judgeTransactionTimeout(row('0s'))).toMatchObject({ verdict: 'fail', reason: 'disabled' });
	});

	it('fails a timeout longer than the margin', () => {
		expect(judgeTransactionTimeout(row('301s'))).toMatchObject({
			verdict: 'fail',
			reason: 'longer_than_settle_margin',
		});
	});

	it('never passes what it cannot see or read: unknown is not a pass', () => {
		expect(judgeTransactionTimeout([])).toMatchObject({ verdict: 'unknown', reason: 'not_visible' });
		expect(judgeTransactionTimeout([{ name: 'db.lock.acquisition.timeout', value: '1s' }]).verdict).toBe('unknown');
		expect(judgeTransactionTimeout(row(null))).toMatchObject({ verdict: 'unknown', reason: 'unparseable' });
		expect(judgeTransactionTimeout(row('soon'))).toMatchObject({ verdict: 'unknown', reason: 'unparseable' });
	});

	it('fails when the old and new setting names disagree', () => {
		expect(judgeTransactionTimeout([...row('5m'), ...row('0s', 'dbms.transaction.timeout')])).toMatchObject({
			verdict: 'fail',
			reason: 'conflicting_values',
		});
	});
});
