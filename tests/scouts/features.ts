import type { ScoutedFeature } from './role.ts';
import { tribeForScouts } from './tribe/tribe.ts';

export const FEATURES: readonly ScoutedFeature[] = [tribeForScouts];
