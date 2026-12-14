import { readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { languageSubset } from '../../../../scripts/build/espeak-language-subset.ts';
import { PROVISIONED_VOICE_HOSTS, RUNTIME_SHOWN_SIZE, THORSTEN_CC0 } from './voice-manifest.ts';

const resolve = createRequire(import.meta.url).resolve;

describe('the curated voice', () => {
	it('is fetched from a fixed revision of its repository on an allowed host, with a model pin and bounds', () => {
		for (const artifact of [THORSTEN_CC0.model, THORSTEN_CC0.config]) {
			const url = new URL(artifact.url);
			expect(url.protocol).toBe('https:');
			expect(PROVISIONED_VOICE_HOSTS).toContain(url.host);
			expect(artifact.url.startsWith(`${THORSTEN_CC0.repository}/resolve/${THORSTEN_CC0.revision}/`)).toBe(true);
		}
		expect(THORSTEN_CC0.revision).toMatch(/^[0-9a-f]{40}$/);
		expect(THORSTEN_CC0.model.sha256).toMatch(/^[0-9a-f]{64}$/);
		expect(THORSTEN_CC0.model.bytes.max).toBeLessThan(70_000_000);
	});

	it('names the runtime size the page states', () => {
		const phonemizer = resolve('@diffusionstudio/piper-wasm/build/piper_phonemize.js');
		const subset = languageSubset(
			readFileSync(phonemizer, 'utf8'),
			new Uint8Array(readFileSync(phonemizer.replace(/\.js$/, '.data'))),
			THORSTEN_CC0.language,
		);
		const bytes =
			statSync(resolve('onnxruntime-web/ort-wasm-simd-threaded.wasm')).size +
			statSync(phonemizer.replace(/\.js$/, '.wasm')).size +
			subset.bytes.byteLength;
		expect(Number.parseFloat(RUNTIME_SHOWN_SIZE)).toBeCloseTo(bytes / 1e6, 0);
	});
});
