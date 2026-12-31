import type { HologramTone } from '#lib/holograms/hologram-talk.ts';

export const HOLOGRAM_TONES: Record<HologramTone, string> = {
	cyan: '#35d6f2',
	gold: '#d9a24a',
	light: '#8cf3ff',
	ivory: '#f4e9d2',
};

export const HOLOGRAM_STAGE_COLORS = {
	backdropEdge: '#030711',
	backdropMiddle: '#0d2140',
	horizon: '#1a3a5c',
	glass: '#07354a',
	keyLight: '#fff0dc',
	rimLight: '#ff9a45',
	coolLight: '#86b4ff',
	hologramLight: '#3fdcff',
} as const;
