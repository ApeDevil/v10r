import type { HologramTone } from '#lib/holograms/hologram-talk.ts';

export const HOLOGRAM_TONES: Record<HologramTone, string> = {
	cyan: '#35d6f2',
	gold: '#d9a24a',
	light: '#8cf3ff',
	ivory: '#f4e9d2',
};

export const HOLOGRAM_STAGE_COLORS = {
	backdropEdge: '#060b16',
	backdropMiddle: '#122036',
	glass: '#0b5f74',
	keyLight: '#fff1de',
	rimLight: '#ffa04c',
	coolLight: '#7fb6ff',
	hologramLight: '#3fdcff',
} as const;
