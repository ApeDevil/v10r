import { describe, expect, it } from 'vitest';
import { MAX_PHONEME_IDS, phonemeIds, readVoiceConfig, sentences } from './voice-config.ts';
import { THORSTEN_CC0 } from './voice-manifest.ts';

const RAW = {
	audio: { sample_rate: 22050 },
	espeak: { voice: 'de' },
	inference: { noise_scale: 0.667, length_scale: 1, noise_w: 0.8 },
	phoneme_type: 'espeak',
	phoneme_id_map: { _: [0], '^': [1], $: [2], a: [14], ˈ: [120] },
	num_symbols: 256,
	num_speakers: 1,
};

describe('readVoiceConfig', () => {
	it('accepts the curated voice shape and refuses any other', () => {
		expect(readVoiceConfig(RAW, THORSTEN_CC0)?.noiseW).toBe(0.8);
		expect(readVoiceConfig({ ...RAW, audio: { sample_rate: 16000 } }, THORSTEN_CC0)).toBeNull();
		expect(readVoiceConfig({ ...RAW, espeak: { voice: 'en-us' } }, THORSTEN_CC0)).toBeNull();
		expect(readVoiceConfig({ ...RAW, num_speakers: 2 }, THORSTEN_CC0)).toBeNull();
		expect(readVoiceConfig({ ...RAW, phoneme_id_map: { a: [999] } }, THORSTEN_CC0)).toBeNull();
		expect(readVoiceConfig({ ...RAW, inference: { noise_scale: 9 } }, THORSTEN_CC0)).toBeNull();
		expect(readVoiceConfig('nope', THORSTEN_CC0)).toBeNull();
	});
});

describe('phonemeIds', () => {
	const config = readVoiceConfig(RAW, THORSTEN_CC0);
	it('frames phonemes as Piper does: start, pad after each, end; unknown phonemes are skipped', () => {
		expect(phonemeIds(['ˈ', 'a', '?'], config?.phonemeIdMap ?? {})).toEqual([1, 0, 120, 0, 14, 0, 2]);
	});
	it('refuses input beyond its bound', () => {
		expect(phonemeIds(Array(MAX_PHONEME_IDS).fill('a'), config?.phonemeIdMap ?? {})).toEqual([]);
	});
});

describe('sentences', () => {
	it('splits the sample into sentences', () => {
		expect(sentences('Guten Tag. Wie geht es? Gut.', 'de')).toEqual(['Guten Tag.', 'Wie geht es?', 'Gut.']);
	});
});
