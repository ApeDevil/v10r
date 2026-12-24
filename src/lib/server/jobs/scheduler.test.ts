import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { DEFAULT_JOB_INTERVAL_MS, JOB_STARTUP_DELAY_MS } from './config';

const started: string[] = [];
const unfinished = new Map<string, { resolve: (run: object) => void; reject: (reason: Error) => void }>();

vi.mock('$app/env', () => ({ building: false, dev: false }));
vi.mock('#lib/server/platform/index.ts', () => ({ platform: { id: 'container', persistent: true } }));
vi.mock('./index', () => ({ jobs: { digest: {}, delivery: {}, cleanup: {} } }));
vi.mock('./runner', () => ({
	runJob: (slug: string) => {
		started.push(slug);
		return new Promise((resolve, reject) => unfinished.set(slug, { resolve, reject }));
	},
}));

const settled = () => vi.advanceTimersByTimeAsync(0);

describe('persistent-host scheduler', () => {
	beforeAll(async () => {
		globalThis.__v10r_scheduler = undefined;
		vi.useFakeTimers();
		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'error').mockImplementation(() => {});
		await import('./scheduler');
	});

	afterAll(() => {
		process.emit('SIGTERM');
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it('runs the registry one job at a time in registry order, and a failing start does not stop the rest', async () => {
		await vi.advanceTimersByTimeAsync(JOB_STARTUP_DELAY_MS);
		expect(started).toEqual(['digest']);

		unfinished.get('digest')?.resolve({ status: 'success', durationMs: 1 });
		await settled();
		expect(started).toEqual(['digest', 'delivery']);

		unfinished.get('delivery')?.reject(new Error('claim statement failed'));
		await settled();
		expect(started).toEqual(['digest', 'delivery', 'cleanup']);
	});

	it('starts again on the flat interval', async () => {
		started.length = 0;
		await vi.advanceTimersByTimeAsync(DEFAULT_JOB_INTERVAL_MS);
		expect(started).toEqual(['digest']);
	});
});
