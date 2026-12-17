import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { languageSubset } from './espeak-language-subset.ts';

const loaderPath = createRequire(import.meta.url).resolve('@diffusionstudio/piper-wasm/build/piper_phonemize.js');
const loader = readFileSync(loaderPath, 'utf8');
const data = new Uint8Array(readFileSync(loaderPath.replace(/\.js$/, '.data')));

describe('languageSubset', () => {
	it('keeps the phoneme tables and German alone, byte for byte', () => {
		const { metadata, bytes } = languageSubset(loader, data, 'de');
		expect(metadata.files.map((file) => file.filename).sort()).toEqual(
			[
				'/espeak-ng-data/de_dict',
				'/espeak-ng-data/intonations',
				'/espeak-ng-data/lang/gmw/de',
				'/espeak-ng-data/phondata',
				'/espeak-ng-data/phonindex',
				'/espeak-ng-data/phontab',
			].sort(),
		);
		expect(bytes.byteLength).toBe(metadata.remote_package_size);
		expect(bytes.byteLength).toBeLessThan(data.byteLength / 20);
		const full = JSON.parse(/loadPackage\((\{"files":.*?\})\)/s.exec(loader)?.[1] ?? '{}') as typeof metadata;
		for (const file of metadata.files) {
			const original = full.files.find((entry) => entry.filename === file.filename);
			expect(original).toBeDefined();
			if (original) expect(bytes.subarray(file.start, file.end)).toEqual(data.subarray(original.start, original.end));
		}
	});

	it('refuses a language it has no dictionary for', () => {
		expect(() => languageSubset(loader, data, 'xx')).toThrow(/xx_dict/);
	});
});
