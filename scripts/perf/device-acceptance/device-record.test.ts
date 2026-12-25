import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
	CHECK_NAMES,
	type DeviceRecord,
	judge,
	SCENE_NAMES,
	type SceneResult,
	unmeasuredRecord,
} from './device-record.ts';

const beside = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');

const smooth: SceneResult = {
	capturedAt: '2026-12-25T12:00:00.000Z',
	runs: 3,
	frames: 300,
	displayHz: 60,
	battery: { percent: 80, charging: false },
	busyP50: 8,
	busyP95: 14,
	busyP50PerRun: [8, 8, 8],
	intervalP50: 16.7,
	intervalP95: 16.8,
	overTargetShare: 0.01,
	missedShare: 0.02,
};

function completeRecord(): DeviceRecord {
	return {
		stated: {
			device: 'Phone A',
			operatingSystem: 'Android 16',
			revision: '721d1d1',
			refreshRateSettingHz: 60,
			powerSource: 'battery',
			powerSaver: false,
			thermalStatusBefore: '0',
			thermalStatusAfter: '0',
			brightnessPercent: 50,
		},
		read: {
			hardware: 'android',
			browser: 'Chrome/150',
			model: 'Phone A',
			platformVersion: '16',
			appVersion: '1',
			screen: { width: 400, height: 900, pixelRatio: 2.5 },
			cores: 8,
			memoryGb: 4,
			webglRenderer: 'Adreno 610',
			drawingChosen: 'webgl',
		},
		scenes: Object.fromEntries(SCENE_NAMES.map((name) => [name, { ...smooth }])) as DeviceRecord['scenes'],
		fallback: { drawingAfterLoss: 'svg', placeKept: true, stillNavigates: true },
		trace: {
			file: 'phone-a.trace.json.gz',
			sha256: 'a'.repeat(64),
			bytes: 1,
			scene: 'unfold-webgl',
			capturedAt: '2026-12-25T12:10:00.000Z',
			browser: 'Chrome/150',
			hardware: 'android',
			framesDrawn: 300,
			framesDropped: 3,
			gpuBusyMs: 900,
		},
		checks: Object.fromEntries(CHECK_NAMES.map((name) => [name, 'pass'])) as DeviceRecord['checks'],
	};
}

const changed = (change: (record: DeviceRecord) => void) => {
	const record = completeRecord();
	change(record);
	return judge(record);
};

describe('judging a device record', () => {
	it('accepts a complete record of a phone that meets the target', () => {
		expect(judge(completeRecord())).toEqual({ verdict: 'accepted', missing: [], failed: [] });
	});

	it('names every fact, scene and check of an unmeasured device', () => {
		const { verdict, missing } = judge(unmeasuredRecord());
		expect(verdict).toBe('incomplete');
		expect(missing).toHaveLength(9 + SCENE_NAMES.length + CHECK_NAMES.length + 3);
	});

	it('never accepts a simulated run, however complete', () => {
		expect(
			changed(({ read, trace }) => {
				if (read) read.hardware = 'simulated';
				if (trace) trace.hardware = 'simulated';
			}).verdict,
		).toBe('rehearsal');
	});

	it.each<[string, (record: DeviceRecord) => void]>([
		['a trace from another device', ({ trace }) => Object.assign(trace ?? {}, { hardware: 'unconfirmed' })],
		['a software renderer', ({ read }) => Object.assign(read ?? {}, { webglRenderer: 'ANGLE (Google, SwiftShader)' })],
		['a trace from another browser', ({ trace }) => Object.assign(trace ?? {}, { browser: 'Chrome/149' })],
		['a missing WebGL run where the page chooses WebGL', ({ scenes }) => (scenes['unfold-webgl'] = 'unavailable')],
		['an untried lost context where the page chooses WebGL', (record) => (record.fallback = 'unavailable')],
		[
			'charging where battery was stated',
			({ scenes }) => (scenes['narrative-svg'] = { ...smooth, battery: { percent: 80, charging: true } }),
		],
		[
			'a display faster than its stated setting',
			({ scenes }) => (scenes['narrative-svg'] = { ...smooth, displayHz: 120 }),
		],
		['an unanswered accessibility check', ({ checks }) => (checks['text-at-200-percent'] = null)],
	])('stays incomplete with %s', (_, change) => {
		const { verdict, missing } = changed(change);
		expect(verdict).toBe('incomplete');
		expect(missing).toHaveLength(1);
	});

	it.each<[string, (record: DeviceRecord) => void]>([
		['main-thread work over the target', ({ scenes }) => (scenes['unfold-webgl'] = { ...smooth, busyP95: 16.8 })],
		[
			'frames missed with an idle main thread',
			({ scenes }) => (scenes['narrative-svg'] = { ...smooth, missedShare: 0.06 }),
		],
		[
			'a fallback that loses the place',
			(record) => (record.fallback = { drawingAfterLoss: 'svg', placeKept: false, stillNavigates: true }),
		],
		['a failed accessibility check', ({ checks }) => (checks.rotation = 'fail')],
	])('refuses %s', (_, change) => {
		const { verdict, failed } = changed(change);
		expect(verdict).toBe('not accepted');
		expect(failed).toHaveLength(1);
	});

	it('stays incomplete with a browser that does not say it is a phone', () => {
		const { verdict, missing } = changed(({ read, trace }) => {
			for (const source of [read, trace]) Object.assign(source ?? {}, { hardware: 'unconfirmed' });
		});
		expect({ verdict, missing }).toEqual({
			verdict: 'incomplete',
			missing: ['read.hardware: the browser did not say it runs on a phone'],
		});
	});

	it('accepts a device without WebGL on its SVG drawing', () => {
		expect(
			changed((record) => {
				if (record.read) Object.assign(record.read, { drawingChosen: 'svg', webglRenderer: null });
				record.scenes['unfold-webgl'] = 'unavailable';
				record.fallback = 'unavailable';
			}).verdict,
		).toBe('accepted');
	});

	it('reports a slow SVG fallback without refusing a phone that draws with WebGL', () => {
		expect(changed(({ scenes }) => (scenes['unfold-svg'] = { ...smooth, busyP95: 90 })).verdict).toBe('accepted');
	});
});

describe('the files beside the judge', () => {
	it('offers a template with nothing measured', () => {
		expect(JSON.parse(beside('record.template.json'))).toEqual(unmeasuredRecord());
	});

	it.each(['low-phone', 'low-phone-without-webgl'])('keeps the %s rehearsal a rehearsal', (name) => {
		expect(judge(JSON.parse(beside(`rehearsal/${name}.json`))).verdict).toBe('rehearsal');
	});

	it('plays the scenes and motion lengths of the spatial frame probe', () => {
		const probe = beside('../spatial-frame-probe.ts');
		const capture = beside('capture.ts');
		const shared = [
			/const PRODUCT_BROWSER = .*/,
			/const NARRATIVE = .*/,
			/const UNFOLDS = .*/,
			/const SCROLLED_FRAMES = .*/,
		];
		for (const line of shared) expect(capture.match(line)?.[0]).toBe(probe.match(line)?.[0]);
	});
});
