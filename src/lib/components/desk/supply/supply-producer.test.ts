import { describe, expect, it, vi } from 'vitest';
import { createSupplyLog, type SupplyUnitRef } from '#lib/desk/supply-log.ts';
import { checkSupplyLog } from '#lib/showcases/supply/supply-log-checks.ts';
import { createSupplyProducer, SupplyFailure, type SupplyModule } from './supply-producer.ts';

const panel: SupplyUnitRef = { kind: 'panel', id: 'panel:sheet:sheet-1', parent: 'panel:sheet' };

function adaptiveProducer() {
	const log = createSupplyLog('load-1', () => 0);
	return { log, producer: createSupplyProducer(log, 'adaptive') };
}

const sheet = (load: () => Promise<string>): SupplyModule<string> => ({
	code: 'code:sheet-panel',
	evaluatedAtStartup: false,
	load,
});

describe('supply producer', () => {
	it('declares without loading and loads only when a unit is supplied', async () => {
		const { log, producer } = adaptiveProducer();
		const load = vi.fn(() => Promise.resolve('Sheet'));
		producer.emit({ kind: 'panel', id: 'panel:sheet', parent: 'catalog' }, 'declared', {
			label: 'Budget sheet',
			discoverableVia: ['activity-bar'],
		});
		expect(load).not.toHaveBeenCalled();

		producer.emit(panel, 'requested', { trigger: 'user', via: 'activity-bar' });
		await expect(producer.supply(sheet(load), panel)).resolves.toBe('Sheet');
		expect(load).toHaveBeenCalledOnce();
		expect(checkSupplyLog(log.snapshot())).toEqual([]);
	});

	it('hands over a value the page already holds without loading it', () => {
		const { log, producer } = adaptiveProducer();
		const load = vi.fn(() => Promise.resolve('Sheet'));
		expect(producer.reuse(sheet(load))).toBeNull();
		expect(producer.reuse({ ...sheet(load), held: 'Sheet' })).toBe('Sheet');
		expect(load).not.toHaveBeenCalled();
		expect(log.snapshot().map((event) => event.type)).toEqual(['code-started', 'code-settled']);
	});

	it('reports a failed load as retryable, and a second attempt converges', async () => {
		const { log, producer } = adaptiveProducer();
		vi.stubGlobal('navigator', { onLine: true });
		const load = vi.fn().mockRejectedValueOnce(new Error('refused')).mockResolvedValueOnce('Sheet');
		await expect(producer.supply(sheet(load), panel)).rejects.toBeInstanceOf(SupplyFailure);
		vi.unstubAllGlobals();
		expect(log.snapshot().find((event) => event.type === 'failed')?.detail).toMatchObject({
			phase: 'code',
			reason: 'refused',
			retryable: true,
		});
		await expect(producer.supply(sheet(load), panel)).resolves.toBe('Sheet');
	});

	it('counts open work until each piece is stopped', () => {
		const { producer } = adaptiveProducer();
		const stopListener = vi.fn();
		const stop = producer.startWork(panel, 'listener', 'first-use', stopListener);
		const stopTimer = producer.startWork(panel, 'timer', 'save', () => {});
		expect(producer.openWork(panel)).toBe(2);
		stop();
		stop();
		stopTimer();
		expect(stopListener).toHaveBeenCalledOnce();
		expect(producer.openWork(panel)).toBe(0);
	});

	it('calls code retained after its last holder leaves, as a deduction, and reuse unknown in size', async () => {
		const { log, producer } = adaptiveProducer();
		const module = sheet(() => Promise.resolve('Sheet'));
		await producer.supply(module, panel);
		producer.acquire(panel, module.code);
		producer.release(panel, module.code);
		expect(log.snapshot().at(-1)).toMatchObject({ type: 'retained', evidence: 'inferred' });

		await producer.supply(module, panel);
		expect(log.snapshot().at(-1)).toMatchObject({
			type: 'code-settled',
			detail: { bytes: null, cache: 'memory' },
		});
	});

	it('hands back loaded code at once, without a second load, and nothing before the first one', async () => {
		const { log, producer } = adaptiveProducer();
		const load = vi.fn(() => Promise.resolve('Sheet'));
		const module = sheet(load);
		expect(producer.reuse(module)).toBeNull();
		expect(log.snapshot()).toEqual([]);

		await producer.supply(module, panel);
		producer.simulateOffline(true);
		expect(producer.reuse(module)).toBe('Sheet');
		expect(load).toHaveBeenCalledOnce();
		expect(log.snapshot().at(-1)).toMatchObject({
			type: 'code-settled',
			detail: { outcome: 'ok', bytes: null, cache: 'memory' },
		});
		expect(checkSupplyLog(log.snapshot())).toEqual([]);
	});

	it('keeps nothing from a failed load, so Retry loads again', async () => {
		const { producer } = adaptiveProducer();
		vi.stubGlobal('navigator', { onLine: true });
		const load = vi.fn().mockRejectedValueOnce(new Error('refused')).mockResolvedValueOnce('Sheet');
		const module = sheet(load);
		await expect(producer.supply(module, panel)).rejects.toBeInstanceOf(SupplyFailure);
		vi.unstubAllGlobals();
		expect(producer.reuse(module)).toBeNull();
		await expect(producer.supply(module, panel)).resolves.toBe('Sheet');
		expect(producer.reuse(module)).toBe('Sheet');
	});
});
