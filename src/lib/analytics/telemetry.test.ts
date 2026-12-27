import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('$app/env', () => ({ browser: true, building: false, dev: false, version: 'test' }));
vi.mock('web-vitals/attribution', () => ({
	onCLS: () => {},
	onFCP: () => {},
	onINP: () => {},
	onLCP: () => {},
	onTTFB: () => {},
}));
const beacon = vi.hoisted(() => vi.fn());
vi.mock('./transport', () => ({ beacon }));

const listeners = new Map<string, (event: unknown) => void>();
vi.stubGlobal('addEventListener', (type: string, listener: (event: unknown) => void) => listeners.set(type, listener));
vi.stubGlobal('location', { pathname: '/showcases/desk' });
vi.stubGlobal('document', { visibilityState: 'visible' });

const { initTelemetry, setTelemetryConsent, suspendTelemetry, trackCommand } = await import('./telemetry.ts');

const leave = () => listeners.get('pagehide')?.({});
const sent = () => JSON.stringify(beacon.mock.calls);

describe('telemetry beside private files', () => {
	beforeAll(() => {
		initTelemetry(() => '/showcases/desk');
		setTelemetryConsent(true);
	});

	it('sends what was recorded before, then nothing until every private view has closed', () => {
		trackCommand('menu', 'before');
		const first = suspendTelemetry();
		expect(sent()).toContain('before');
		beacon.mockClear();
		const second = suspendTelemetry();
		trackCommand('menu', 'Panel › Switch to diary.md');
		first();
		first();
		listeners.get('error')?.({ message: 'cannot read diary.md' });
		leave();
		expect(beacon).not.toHaveBeenCalled();
		second();
		trackCommand('menu', 'after');
		leave();
		expect(sent()).toContain('after');
		expect(sent()).not.toContain('diary');
	});
});
