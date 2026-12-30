import type { StageView } from '#lib/components/3d/holograms/talk-stage.ts';
import type { Composition } from './adaptive-feature-supply-talk.ts';

export const VELO_STAGE_VIEWS: Record<Composition, StageView> = {
	wide: {
		center: [-0.06, 1.17],
		width: 2.3,
		height: 1.3,
		presenter: { at: [-0.71, 0, 0.06], turn: 0.95 },
		glow: [0.3, 1.1, 0.25],
	},
	tall: {
		center: [0, 1.28],
		width: 1.18,
		height: 2.08,
		presenter: { at: [-0.34, 0, 0.04], turn: 0.8 },
		glow: [0.3, 1.3, 0.3],
	},
};
