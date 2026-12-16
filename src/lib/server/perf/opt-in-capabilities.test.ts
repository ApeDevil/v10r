import { describe, expect, it } from 'vitest';
import { OPT_IN_CAPABILITIES, optInCapabilityOf, partlyShippedCapabilities } from './opt-in-capabilities.ts';

const RUNTIME = [
	'_app/immutable/workers/assets/ort-wasm-simd-threaded-qh98TCA_.wasm',
	'_app/immutable/workers/assets/piper_phonemize-DqQsg3fG.wasm',
	'_app/immutable/assets/espeak-ng-data-de.YCm62YUq.data',
	'_app/immutable/workers/synthesis.worker-CdCb0War.js',
];

describe('opt-in capability files', () => {
	it('names the provisioned voice runtime and nothing that ordinary pages load', () => {
		for (const path of RUNTIME) expect(optInCapabilityOf(path)).toBe('provisioned-voice-runtime');
		expect(optInCapabilityOf(`/${RUNTIME[0]}`)).toBe('provisioned-voice-runtime');
		for (const path of [
			'_app/immutable/assets/manifold.B_yLhOkb.wasm',
			'_app/immutable/workers/model-evaluation.worker-Dwu5KDMm.js',
			'_app/immutable/nodes/185.B0OnF71g.js',
			'models/DamagedHelmet.glb',
		]) {
			expect(optInCapabilityOf(path)).toBeNull();
		}
	});

	it('gives the edge rule a path expression that matches every runtime file and nothing else', () => {
		const rule = new RegExp(OPT_IN_CAPABILITIES[0]?.edgeRulePath ?? '$^');
		for (const path of RUNTIME) expect(rule.test(`/${path}`)).toBe(true);
		for (const path of [
			'/_app/immutable/assets/manifold.B_yLhOkb.wasm',
			'/_app/immutable/workers/model-evaluation.worker-Dwu5KDMm.js',
			'/_app/immutable/nodes/185.B0OnF71g.js',
			'/showcases/read-aloud',
		]) {
			expect(rule.test(path)).toBe(false);
		}
	});

	it('accepts a capability shipped whole or withheld whole, and refuses one shipped in part', () => {
		expect(partlyShippedCapabilities(RUNTIME)).toEqual([]);
		expect(partlyShippedCapabilities([])).toEqual([]);
		expect(partlyShippedCapabilities(RUNTIME.slice(1))).toEqual(['provisioned-voice-runtime']);
	});
});
