import type { CameraPose, HologramPoint, Shot } from '#lib/holograms/hologram-talk.ts';
import { FEATURE_IDS, featureNameOf } from './supply-features.ts';

export type Composition = 'wide' | 'tall';

export interface Standing {
	at: HologramPoint;
	turn: number;
	scale: number;
}

export interface SupplyArrangement {
	server: Standing;
	/** Where Velo makes the server, within reach, before it takes its place. */
	serverNear: Standing;
	browser: Standing;
	/** Beside the original in the rack, where the word for it stands. */
	originalAt: number;
	request: { from: HologramPoint; to: HologramPoint; rise: number; label: HologramPoint };
	flight: { near: HologramPoint; turn: number };
	loaded: { at: HologramPoint; width: number; height: number };
	tally: { all: HologramPoint; one: HologramPoint };
	motto: { at: HologramPoint; width: number; height: number };
}

const WIDE_SERVER: Standing = { at: [-1.22, 0.62, -0.2], turn: 0.42, scale: 1 };

export const SUPPLY_ARRANGEMENTS: Record<Composition, SupplyArrangement> = {
	wide: {
		server: WIDE_SERVER,
		serverNear: { at: [-0.86, 0.7, 0.12], turn: 0.36, scale: 1 },
		browser: { at: [1.18, 0.86, -0.2], turn: -0.42, scale: 1.06 },
		originalAt: -0.42,
		request: { from: [0.68, 1.02, 0.12], to: [-0.86, 1.06, 0.12], rise: -0.06, label: [-0.5, 1.2, 0.12] },
		flight: { near: [0.3, 1.02, 0.95], turn: 0.5 },
		loaded: { at: [1.2, 0.3, 0.05], width: 0.8, height: 0.1 },
		tally: { all: [-0.5, 0.05, 0.72], one: [-0.25, 0.05, 0.74] },
		motto: { at: [0.9, 1.2, 0], width: 1.44, height: 0.13 },
	},
	tall: {
		server: { at: [-0.2, 2.24, -0.6], turn: 0.18, scale: 0.86 },
		serverNear: { at: [-0.62, 0.72, 0.16], turn: 0.42, scale: 0.86 },
		browser: { at: [0.42, 0.9, -0.5], turn: -0.3, scale: 0.86 },
		originalAt: -0.4,
		request: { from: [0.5, 1.36, -0.3], to: [0.12, 1.96, -0.4], rise: 0.05, label: [0.62, 1.78, -0.3] },
		flight: { near: [0.1, 1.1, 0.8], turn: 0.4 },
		loaded: { at: [0.42, 0.42, -0.3], width: 0.7, height: 0.085 },
		tally: { all: [-0.41, 0.06, 0.62], one: [-0.1, 0.05, 0.72] },
		motto: { at: [0, 2.12, 0], width: 1.12, height: 0.12 },
	},
};

export type SupplyTake =
	| 'overload'
	| 'question'
	| 'rethink'
	| 'extend'
	| 'trace'
	| 'names'
	| 'request'
	| 'sent'
	| 'copy'
	| 'throw'
	| 'flight'
	| 'run'
	| 'reopen'
	| 'payoff';

type Take = Omit<Shot, 'moves' | 'at'> & { moves?: readonly { at: number; for: number; to: CameraPose }[] };

const pose = (eye: HologramPoint, look: HologramPoint, lens: number): CameraPose => ({ eye, look, lens });

export const SUPPLY_TAKES: Record<Composition, Record<SupplyTake, Take>> = {
	wide: {
		overload: {
			camera: pose([0.05, 0.92, 4.8], [-0.02, 0.81, 0], 27),
			moves: [{ at: 0.3, for: 5.6, to: pose([-0.1, 0.96, 4.35], [-0.08, 0.81, 0], 27) }],
			figure: { at: [0.16, 0, 0], turn: -1.25 },
		},
		question: {
			camera: pose([0.5, 1.2, 3.5], [-0.32, 0.98, 0], 28),
			moves: [{ at: 0, for: 4.6, to: pose([0.38, 1.24, 2.9], [-0.22, 1.08, 0], 28) }],
			figure: { at: [0.1, 0, 0], turn: -0.3 },
		},
		rethink: {
			camera: pose([-0.18, 1.5, 1.55], [0.06, 1.46, 0.1], 24),
			moves: [{ at: 0, for: 3.6, to: pose([-0.12, 1.5, 1.2], [0.05, 1.48, 0.1], 24) }],
			figure: { at: [0.1, 0, 0], turn: -0.2 },
			lenses: ['thought.all', 'thought.one'],
			focus: { on: 'head', softness: 0.28 },
		},
		extend: {
			camera: pose([0.42, 1.2, 1.75], [0.2, 1.24, 0.15], 34),
			moves: [{ at: 0.4, for: 1.6, to: pose([0.66, 1.3, 1.85], [0.26, 1.42, 0.15], 34) }],
			figure: { at: [0, 0, 0], turn: -0.15 },
			focus: { on: 'pointer_tip', softness: 0.7 },
		},
		trace: {
			camera: pose([-0.25, 0.9, 2.7], [-0.42, 0.78, 0], 33),
			moves: [{ at: 0.9, for: 4.2, to: pose([-0.4, 1.16, 3.35], [-0.42, 0.94, 0], 33) }],
			figure: { at: [-0.12, 0, 0.12], turn: -1.3 },
		},
		names: {
			camera: pose([-0.1, 1.15, 4.4], [-0.08, 0.86, -0.1], 28),
			moves: [{ at: 0.4, for: 5.4, to: pose([0.12, 1.12, 4.0], [0.04, 0.88, -0.1], 28) }],
			figure: { at: [-0.05, 0, -0.42], turn: 0.25 },
		},
		request: {
			camera: pose([-0.55, 1.5, 1.75], [0.62, 1.12, -0.12], 34),
			moves: [{ at: 0, for: 3, to: pose([-0.6, 1.5, 1.55], [0.7, 1.14, -0.12], 34) }],
			figure: { at: [0.18, 0, 0.12], turn: 1.75 },
		},
		sent: {
			camera: pose([0.1, 1.08, 4.3], [0, 0.88, -0.1], 28),
			moves: [{ at: 0, for: 2.6, to: pose([-0.12, 1.08, 4.1], [-0.08, 0.88, -0.1], 28) }],
			figure: { at: [-0.05, 0, -0.35], turn: 0.1 },
		},
		copy: {
			camera: pose([-0.32, 1.2, 2.85], [-0.56, 1.1, -0.05], 31),
			moves: [{ at: 0.6, for: 4, to: pose([-0.3, 1.2, 2.5], [-0.6, 1.09, 0], 30) }],
			figure: { at: [-0.16, 0, 0.05], turn: -0.35 },
		},
		throw: {
			camera: pose([0.35, 0.95, 3.5], [0.12, 0.92, 0], 30),
			figure: { at: [-0.2, 0, 0.05], turn: 0.5 },
		},
		flight: {
			camera: pose([0.25, 1.06, 2.35], [0.1, 1.0, 0], 34),
			moves: [{ at: 0, for: 1.4, to: pose([0.62, 1.04, 2.3], [0.52, 0.98, 0], 34) }],
			figure: { at: [-0.45, 0, -0.5], turn: 0.6 },
			focus: { on: 'copy', softness: 1.5 },
			sharp: ['copy'],
		},
		run: {
			camera: pose([1.5, 0.62, 1.5], [1.12, 0.87, -0.2], 34),
			moves: [{ at: 0, for: 3.4, to: pose([1.3, 0.76, 1.35], [1.16, 0.87, -0.2], 34) }],
			figure: { at: [0.1, 0, -0.75], turn: 0.9 },
			focus: { on: 'browser', softness: 1.1 },
			sharp: ['browser', 'copy', ...FEATURE_IDS.map(featureNameOf)],
		},
		reopen: {
			camera: pose([0.45, 1.16, 3.1], [0.7, 1.0, -0.1], 32),
			moves: [{ at: 0, for: 5.6, to: pose([0.5, 1.18, 2.9], [0.7, 1.05, -0.1], 32) }],
			figure: { at: [0.18, 0, 0.12], turn: 1.35 },
		},
		payoff: {
			camera: pose([-0.12, 0.96, 4.35], [-0.24, 0.81, 0], 27),
			moves: [
				{ at: 0.5, for: 8, to: pose([-0.18, 0.96, 4.25], [-0.27, 0.81, 0], 27) },
				{ at: 9, for: 3.6, to: pose([0.12, 1.14, 3.3], [0.22, 1.1, 0], 28) },
			],
			figure: { at: [-0.35, 0, 0], turn: 0.1 },
			beside: { beat: 'overload', from: 3.3, pace: 0.55, at: 2.6, until: 8.3 },
		},
	},
	tall: {
		overload: {
			camera: pose([-0.1, 0.95, 4.8], [-0.14, 0.79, 0], 33),
			moves: [{ at: 0.3, for: 5.6, to: pose([-0.22, 1.0, 4.5], [-0.14, 0.79, 0], 33) }],
			figure: { at: [0.18, 0, 0], turn: -1.2 },
		},
		question: {
			camera: pose([0.3, 1.2, 4.4], [-0.16, 0.98, 0], 33),
			moves: [{ at: 0, for: 4.6, to: pose([0.24, 1.24, 4.0], [-0.12, 1.04, 0], 33) }],
			figure: { at: [0.18, 0, 0], turn: -0.3 },
		},
		rethink: {
			camera: pose([-0.18, 1.5, 1.9], [0.05, 1.45, 0.1], 32),
			moves: [{ at: 0, for: 3.6, to: pose([-0.12, 1.5, 1.6], [0.05, 1.47, 0.1], 32) }],
			figure: { at: [0.05, 0, 0], turn: -0.2 },
			lenses: ['thought.all', 'thought.one'],
			focus: { on: 'head', softness: 0.45 },
		},
		extend: {
			camera: pose([0.3, 1.1, 2.6], [0.05, 1.12, 0.15], 40),
			figure: { at: [0, 0, 0], turn: -0.15 },
			focus: { on: 'pointer_tip', softness: 0.7 },
		},
		trace: {
			camera: pose([-0.1, 0.95, 3.3], [-0.36, 0.86, 0], 38),
			moves: [
				{ at: 0.9, for: 3.6, to: pose([-0.14, 1.12, 3.6], [-0.36, 0.92, 0], 38) },
				{ at: 4.6, for: 1.3, to: pose([0, 1.3, 4.9], [0.04, 1.26, -0.1], 36) },
			],
			figure: { at: [0.28, 0, 0.3], turn: -1.3 },
		},
		names: {
			camera: pose([0, 1.35, 4.8], [0.04, 1.28, -0.2], 34),
			moves: [{ at: 0.4, for: 5.4, to: pose([0.05, 1.34, 4.6], [0.05, 1.28, -0.2], 34) }],
			figure: { at: [-0.36, 0, -0.75], turn: 0.4 },
		},
		request: {
			camera: pose([-0.35, 1.5, 2.9], [0.12, 1.34, -0.3], 42),
			moves: [{ at: 0, for: 4.6, to: pose([-0.38, 1.5, 3.1], [0.1, 1.4, -0.3], 42) }],
			figure: { at: [-0.32, 0, 0.0], turn: 1.75 },
		},
		sent: {
			camera: pose([0, 1.35, 4.9], [0.05, 1.3, -0.2], 34),
			figure: { at: [-0.34, 0, 0.1], turn: 0.2 },
		},
		copy: {
			camera: pose([0, 1.4, 3.9], [-0.06, 1.44, -0.1], 38),
			moves: [{ at: 0.6, for: 4, to: pose([0, 1.38, 3.6], [-0.06, 1.42, 0], 38) }],
			figure: { at: [0.1, 0, 0.1], turn: -0.3 },
		},
		throw: {
			camera: pose([0.25, 1.05, 4.3], [0.1, 1.12, 0], 36),
			figure: { at: [-0.16, 0, 0.1], turn: 0.45 },
		},
		flight: {
			camera: pose([0.1, 1.1, 2.9], [0.02, 1.1, 0], 42),
			moves: [{ at: 0, for: 1.4, to: pose([0.3, 1.06, 2.85], [0.2, 1.06, 0], 42) }],
			figure: { at: [-0.3, 0, -0.5], turn: 0.4 },
			focus: { on: 'copy', softness: 1.5 },
			sharp: ['copy'],
		},
		run: {
			camera: pose([0.85, 0.72, 1.65], [0.44, 0.92, -0.5], 44),
			moves: [{ at: 0, for: 3.4, to: pose([0.68, 0.78, 1.5], [0.43, 0.92, -0.5], 44) }],
			figure: { at: [-0.9, 0, -0.2], turn: 0.9 },
			focus: { on: 'browser', softness: 1.1 },
			sharp: ['browser', 'copy', ...FEATURE_IDS.map(featureNameOf)],
		},
		reopen: {
			camera: pose([0, 1.25, 3.5], [0.12, 1.08, -0.2], 38),
			moves: [{ at: 0, for: 5.6, to: pose([0.02, 1.25, 3.3], [0.13, 1.08, -0.2], 38) }],
			figure: { at: [-0.32, 0, 0], turn: 1.35 },
		},
		payoff: {
			camera: pose([0, 1.0, 4.95], [-0.02, 0.82, 0], 33),
			moves: [{ at: 9, for: 3.6, to: pose([0, 1.2, 4.6], [0, 1.24, 0], 34) }],
			figure: { at: [-0.1, 0, 0], turn: 0.1 },
			beside: { beat: 'overload', from: 3.3, pace: 0.55, at: 2.6, until: 8.3 },
		},
	},
};
