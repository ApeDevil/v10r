import type { HologramTone } from '#lib/holograms/hologram-talk.ts';

export const HOLOGRAM_TONES: Record<HologramTone, string> = {
	cyan: '#35d6f2',
	gold: '#d9a24a',
	light: '#8cf3ff',
	ivory: '#f4e9d2',
};

export const HOLOGRAM_STAGE_COLORS = {
	backdropEdge: '#070d1a',
	backdropMiddle: '#14243c',
	glass: '#0b5f74',
	keyLight: '#fff1de',
	rimLight: '#ffa65a',
	coolLight: '#7fb6ff',
	hologramLight: '#3fdcff',
} as const;
