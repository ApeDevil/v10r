import { describe, expect, it } from 'vitest';
import { BYTE_CLASSES, CEILING_CLASSES } from '#lib/ced/movement-census.ts';
import { acceptedGzip, budgets, ceilings } from './budgets';
import { checkRatchets, isScoreable, type LabSnapshot, scoreSnapshot, snapshot, snapshotAgeDays } from './snapshot';

/**
 * The ratchet.
 *
 * Everything else in the observatory reports; this is the only part that fails a
 * build. Bundle weight is uniquely suited to a gate because it is invisible in
 * review (a one-line import can add 100 KB), deterministic (same source, same
 * number), and only catchable before shipping — by the time RUM reflects it,
 * users already downloaded it.
 */
describe('lab snapshot ratchet', () => {
	it('was generated from a production build', () => {
		expect(
			isScoreable(),
			`snapshot.json records NODE_ENV=${snapshot.nodeEnv}. A dev-mode build inflates client JS ~9%, so its ` +
				'numbers cannot be compared against ceilings measured from a production build. Regenerate:\n' +
				'  podman exec -e NODE_ENV=production v10r bun run build\n' +
				'  podman exec -e NODE_ENV=production v10r bun run scripts/perf/snapshot.ts',
		).toBe(true);
	});

	it('was gzipped by the zlib revision its ceilings were accepted with', () => {
		expect(snapshot.zlib, acceptedGzip.note).toBe(acceptedGzip.zlib);
	});

	it('scores no snapshot that another zlib revision gzipped, even one within every ceiling', () => {
		const nodeZlib = process.versions.zlib;
		expect(nodeZlib).not.toBe(acceptedGzip.zlib);
		expect(() => checkRatchets({ ...snapshot, zlib: nodeZlib })).toThrow(nodeZlib);
	});

	it.each(checkRatchets())('$metric stays within its accepted ceiling', ({ metric, value, ceiling, exceeds }) => {
		expect(
			exceeds,
			`${metric} grew to ${value}, past the accepted ceiling of ${ceiling}.\n` +
				'Either find what was added and remove it, or — if the growth is deliberate and worth it — raise the ' +
				`ceiling in src/lib/server/perf/budgets.json as an explicit decision.`,
		).toBe(false);
	});

	// A ceiling naming a metric the snapshot stopped emitting would otherwise pass
	// forever by checking nothing at all.
	it('every ceiling names a metric the snapshot actually measures', () => {
		expect(() => checkRatchets()).not.toThrow();
		expect(Object.keys(ceilings).length).toBeGreaterThan(0);
	});

	it('carries the provenance needed to reproduce it', () => {
		expect(snapshot.generatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
		// A number with no source revision cannot be reproduced or bisected.
		expect(snapshot.gitSha, 'regenerate with -e GIT_SHA=$(git rev-parse --short HEAD)').toMatch(
			/^[0-9a-f]{7,40}(-dirty)?$/,
		);
		expect(snapshot.metrics.route_count).toBeGreaterThan(0);
		expect(snapshot.metrics.chunk_count).toBeGreaterThan(0);
		expect(snapshot.metrics.median_route_files).toBeGreaterThan(0);
		expect(snapshot.metrics.max_route_files).toBeGreaterThanOrEqual(snapshot.metrics.median_route_files);
	});

	it('scores every target metric against a real budget', () => {
		for (const scored of scoreSnapshot()) {
			expect(budgets[scored.budget], scored.budget).toBeDefined();
			expect(Number.isFinite(scored.value), scored.metric).toBe(true);
			expect(['pass', 'warn', 'fail']).toContain(scored.verdict);
		}
	});

	// Staleness is reported on /admin/perf, never enforced here: a gate that fails
	// because nobody re-ran a build teaches people to skip the gate.
	it('treats an unparseable timestamp as infinitely stale rather than fresh', () => {
		expect(snapshotAgeDays()).toBeGreaterThanOrEqual(0);
		const broken = { ...snapshot, generatedAt: 'not-a-date' } as LabSnapshot;
		expect(snapshotAgeDays(broken)).toBe(Number.POSITIVE_INFINITY);
	});

	it('measures every byte class the built output serves', () => {
		expect(snapshot.transfer.map((line) => line.byteClass).sort()).toEqual([...BYTE_CLASSES].sort());
	});

	const transferCeilings = Object.keys(ceilings).filter((metric) =>
		CEILING_CLASSES[metric]?.some((byteClass) => !['script', 'style'].includes(byteClass)),
	);

	it.each(transferCeilings)('fails the gate when %s grows past its ceiling, and only that metric', (metric) => {
		const grown = {
			...snapshot,
			metrics: { ...snapshot.metrics, [metric]: ceilings[metric] + 0.1 },
		} as LabSnapshot;
		const over = checkRatchets(grown).filter((check) => check.exceeds);
		expect(over.map((check) => check.metric)).toEqual([metric]);
	});

	it.each(Object.keys(ceilings))('fails when %s grows, however much every other metric saves', (metric) => {
		const savedElsewhere = Object.fromEntries(Object.keys(ceilings).map((other) => [other, 0]));
		const regressed = {
			...snapshot,
			metrics: { ...snapshot.metrics, ...savedElsewhere, [metric]: ceilings[metric] + 0.1 },
		} as LabSnapshot;
		expect(
			checkRatchets(regressed)
				.filter((check) => check.exceeds)
				.map((check) => check.metric),
		).toEqual([metric]);
	});

	it('stays green over a red target, because only a ceiling fails the build', () => {
		const target = budgets.route_js_kb.fail;
		expect(ceilings.route_js_kb).toBeGreaterThan(target);
		const red = { ...snapshot, metrics: { ...snapshot.metrics, route_js_kb: target + 1 } } as LabSnapshot;
		expect(scoreSnapshot(red).find((scored) => scored.metric === 'route_js_kb')?.verdict).toBe('fail');
		expect(checkRatchets(red).find((check) => check.metric === 'route_js_kb')?.exceeds).toBe(false);
	});

	it.each([
		'route_js_kb',
		'baseline_js_kb',
		'median_route_js_kb',
		'median_route_files',
		'total_client_js_kb',
	])('accepts %s at its ceiling and refuses it just above', (metric) => {
		const at = (value: number) =>
			checkRatchets({ ...snapshot, metrics: { ...snapshot.metrics, [metric]: value } } as LabSnapshot).find(
				(check) => check.metric === metric,
			)?.exceeds;
		expect(at(ceilings[metric])).toBe(false);
		expect(at(ceilings[metric] + 0.1)).toBe(true);
	});

	it('does not score a snapshot of a development build', () => {
		expect(isScoreable({ ...snapshot, nodeEnv: 'development' })).toBe(false);
	});
});
