import type { ProvisionedVoice } from './voice-manifest.ts';

export interface VoiceConfig {
	sampleRate: number;
	espeakVoice: string;
	phonemeIdMap: Readonly<Record<string, readonly number[]>>;
	noiseScale: number;
	lengthScale: number;
	noiseW: number;
}

export const PHONEME_MARKS = { bos: '^', eos: '$', pad: '_' } as const;
export const MAX_PHONEME_IDS = 4_000;
export const MAX_TEXT_CHARS = 1_000;

function finite(value: unknown, low: number, high: number): number | null {
	return typeof value === 'number' && Number.isFinite(value) && value >= low && value <= high ? value : null;
}

export function readVoiceConfig(raw: unknown, voice: ProvisionedVoice): VoiceConfig | null {
	if (typeof raw !== 'object' || raw === null) return null;
	const config = raw as Record<string, unknown>;
	const audio = config.audio as Record<string, unknown> | undefined;
	const espeak = config.espeak as Record<string, unknown> | undefined;
	const inference = config.inference as Record<string, unknown> | undefined;
	const map = config.phoneme_id_map as Record<string, unknown> | undefined;
	if (config.phoneme_type !== 'espeak' || config.num_speakers !== 1) return null;
	if (audio?.sample_rate !== voice.sampleRate || espeak?.voice !== voice.language) return null;
	if (typeof map !== 'object' || map === null) return null;
	const entries = Object.entries(map);
	if (entries.length === 0 || entries.length > 512) return null;
	const symbols = finite(config.num_symbols, 1, 512);
	if (symbols === null) return null;
	for (const [, ids] of entries) {
		if (!Array.isArray(ids) || ids.length === 0 || ids.some((id) => finite(id, 0, symbols - 1) === null)) return null;
	}
	const phonemeIdMap = map as Record<string, number[]>;
	if (Object.values(PHONEME_MARKS).some((mark) => !phonemeIdMap[mark])) return null;
	const noiseScale = finite(inference?.noise_scale, 0, 2);
	const lengthScale = finite(inference?.length_scale, 0.25, 4);
	const noiseW = finite(inference?.noise_w, 0, 2);
	if (noiseScale === null || lengthScale === null || noiseW === null) return null;
	return { sampleRate: voice.sampleRate, espeakVoice: voice.language, phonemeIdMap, noiseScale, lengthScale, noiseW };
}

export function phonemeIds(phonemes: readonly string[], map: VoiceConfig['phonemeIdMap']): number[] {
	const ids: number[] = [...map[PHONEME_MARKS.bos], ...map[PHONEME_MARKS.pad]];
	for (const phoneme of phonemes) {
		const known = map[phoneme];
		if (!known) continue;
		ids.push(...known, ...map[PHONEME_MARKS.pad]);
	}
	ids.push(...map[PHONEME_MARKS.eos]);
	return ids.length > MAX_PHONEME_IDS ? [] : ids;
}

export function sentences(text: string, language: string): string[] {
	const segmenter = new Intl.Segmenter(language, { granularity: 'sentence' });
	return Array.from(segmenter.segment(text), ({ segment }) => segment.trim()).filter((sentence) => sentence !== '');
}
