import type { CameraPose, HologramPoint, Shot } from '#lib/holograms/hologram-talk.ts';

export type Composition = 'wide' | 'tall';

interface Standing {
	at: HologramPoint;
	turn: number;
	scale: number;
}

export interface SupplyArrangement {
	server: Standing;
	/** Where Velo makes it, within reach, before it takes its place. */
	serverNear: { place: HologramPoint; turn: number; scale: number };
	browser: Standing;
	browserNear: { place: HologramPoint; turn: number; scale: number };
	request: { from: HologramPoint; to: HologramPoint; rise: number; label: HologramPoint };
	annotation: { from: HologramPoint; to: HologramPoint; rise: number };
	loaded: { at: HologramPoint; width: number; height: number };
	/** Where the pointer strikes the copy, and where it flies from there. */
	struck: { at: HologramPoint; away: HologramPoint };
	/** The way of the copy past the camera. */
	flight: { from: HologramPoint; near: HologramPoint; past: HologramPoint; turn: number };
	title: { at: HologramPoint; width: number };
}

export const SUPPLY_ARRANGEMENTS: Record<Composition, SupplyArrangement> = {
	wide: {
		server: { at: [-1.1, 0.76, -0.75], turn: 0.42, scale: 1.65 },
		serverNear: { place: [0.1, 1.04, 0.3], turn: 0.5, scale: 0.72 },
		browser: { at: [1.05, 0.86, -0.6], turn: -0.42, scale: 1.9 },
		browserNear: { place: [0.62, 1.12, 0.4], turn: -0.15, scale: 0.72 },
		request: { from: [0.6, 1.36, -0.4], to: [-0.68, 1.4, -0.5], rise: 0.52, label: [-0.05, 2.0, -0.5] },
		annotation: { from: [-0.28, 0.8, 0.45], to: [0.3, 0.9, 0.35], rise: -0.06 },
		loaded: { at: [1.03, 0.22, -0.35], width: 0.66, height: 0.1 },
		struck: { at: [0.18, 1.2, 0.36], away: [1.3, 1.35, 1.1] },
		flight: { from: [-0.2, 0.96, 0.05], near: [0.8, 1.04, 1.12], past: [1.75, 1.12, 1.75], turn: 0.62 },
		title: { at: [-0.6, 1.08, 0], width: 1.25 },
	},
	tall: {
		server: { at: [-0.16, 2.0, -0.75], turn: 0.16, scale: 1 },
		serverNear: { place: [0.12, 1.04, 0.32], turn: 0.4, scale: 0.72 },
		browser: { at: [0.33, 0.8, -0.45], turn: -0.22, scale: 1.2 },
		browserNear: { place: [0.42, 1.0, 0.4], turn: -0.1, scale: 0.6 },
		request: { from: [0.5, 1.16, -0.35], to: [0.16, 1.72, -0.55], rise: 0.06, label: [0.55, 1.6, -0.4] },
		annotation: { from: [-0.3, 0.74, 0.45], to: [0.2, 0.82, 0.38], rise: -0.05 },
		loaded: { at: [0.34, 0.33, -0.3], width: 0.56, height: 0.085 },
		struck: { at: [0.14, 1.2, 0.36], away: [0.7, 1.4, 1.3] },
		flight: { from: [-0.16, 0.96, 0.05], near: [0.16, 0.92, 1.1], past: [0.85, 0.8, 2.2], turn: 0.45 },
		title: { at: [0, 1.88, 0], width: 0.98 },
	},
};

export type SupplyTake =
	| 'overload'
	| 'question'
	| 'rethink'
	| 'notice'
	| 'trace'
	| 'places'
	| 'request'
	| 'copy'
	| 'flick'
	| 'flight'
	| 'run'
	| 'reopen'
	| 'clear';

type Take = Omit<Shot, 'moves' | 'at'> & { moves?: readonly { at: number; for: number; to: CameraPose }[] };

const pose = (eye: HologramPoint, look: HologramPoint, lens: number): CameraPose => ({ eye, look, lens });

export const SUPPLY_TAKES: Record<Composition, Record<SupplyTake, Take>> = {
	wide: {
		overload: {
			camera: pose([0.2, 0.85, 4.3], [0.12, 0.98, 0], 25),
			moves: [{ at: 0.3, for: 5.4, to: pose([0.34, 0.95, 3.05], [0.18, 1.1, 0], 25) }],
			figure: { at: [0, 0, 0], turn: 1.4 },
		},
		question: {
			camera: pose([0.1, 1.2, 3.6], [0, 1.02, 0], 26),
			moves: [{ at: 0, for: 4, to: pose([0.05, 1.25, 3.0], [0, 1.12, 0], 26) }],
			figure: { at: [0, 0, 0], turn: 0.15 },
		},
		rethink: {
			camera: pose([0.28, 1.46, 1.5], [-0.02, 1.46, 0.1], 22),
			moves: [{ at: 0, for: 4, to: pose([0.24, 1.5, 1.1], [-0.03, 1.5, 0.1], 22) }],
			figure: { at: [0, 0, 0], turn: 0.3 },
			lenses: ['thought.all', 'thought.one'],
		},
		notice: {
			camera: pose([0.7, 0.8, 4.3], [0.1, 0.88, 0], 26),
			moves: [{ at: 0, for: 3.6, to: pose([0.55, 0.95, 3.7], [0.1, 0.95, 0], 26) }],
			figure: { at: [-0.2, 0, 0], turn: 0.35 },
		},
		trace: {
			camera: pose([0.75, 1.3, 2.5], [-0.2, 0.98, 0.1], 34),
			moves: [{ at: 0.8, for: 3.6, to: pose([0.72, 1.36, 2.05], [-0.1, 0.98, 0.15], 34) }],
			figure: { at: [-0.85, 0, 0], turn: 1.15 },
		},
		places: {
			camera: pose([0.0, 1.2, 4.0], [0.0, 0.95, -0.2], 30),
			moves: [{ at: 0.5, for: 6, to: pose([0.1, 1.2, 3.7], [0.05, 0.95, -0.2], 30) }],
			figure: { at: [-0.12, 0, 0.1], turn: 0.55 },
		},
		request: {
			camera: pose([-0.5, 1.4, 2.7], [0.0, 1.26, -0.5], 38),
			moves: [{ at: 0, for: 7, to: pose([-0.32, 1.4, 2.5], [0.02, 1.25, -0.5], 40) }],
			figure: { at: [-0.2, 0, 0.05], turn: 1.65 },
		},
		copy: {
			camera: pose([-0.12, 1.2, 2.8], [-0.35, 1.05, -0.2], 34),
			moves: [{ at: 0.6, for: 4.5, to: pose([-0.14, 1.18, 2.35], [-0.27, 1.05, 0], 36) }],
			figure: { at: [0.2, 0, 0], turn: 0.05 },
		},
		flick: {
			camera: pose([0.9, 1.0, 3.0], [0.1, 1.0, 0], 32),
			figure: { at: [0.0, 0, 0], turn: 0.5 },
		},
		flight: {
			camera: pose([1.0, 1.05, 2.3], [0.05, 0.98, 0], 36),
			figure: { at: [-0.45, 0, -0.95], turn: 0.7 },
			sharp: ['copy'],
		},
		run: {
			camera: pose([1.6, 0.42, 1.25], [1.06, 0.9, -0.6], 34),
			moves: [{ at: 0, for: 4.8, to: pose([1.42, 0.5, 0.95], [1.06, 0.89, -0.6], 34) }],
			figure: { at: [-1.9, 0, -0.4], turn: 0.9 },
			sharp: ['browser', 'copy'],
		},
		reopen: {
			camera: pose([0.5, 1.1, 3.9], [0.5, 0.92, 0], 28),
			moves: [{ at: 0, for: 7, to: pose([0.55, 1.12, 3.5], [0.52, 0.94, 0], 28) }],
			figure: { at: [-0.14, 0, 0], turn: 0.55 },
		},
		clear: {
			camera: pose([0.1, 0.75, 4.7], [0, 0.88, 0], 26),
			moves: [{ at: 0, for: 6.5, to: pose([0, 0.9, 4.0], [0, 0.84, 0], 28) }],
			figure: { at: [0.5, 0, 0], turn: 0.05 },
		},
	},
	tall: {
		overload: {
			camera: pose([0.2, 0.9, 4.6], [0.1, 0.95, 0], 30),
			moves: [{ at: 0.3, for: 5.4, to: pose([0.3, 0.95, 3.9], [0.12, 1.0, 0], 30) }],
			figure: { at: [0, 0, 0], turn: 1.3 },
		},
		question: {
			camera: pose([0.1, 1.2, 4.4], [0, 0.95, 0], 30),
			moves: [{ at: 0, for: 4, to: pose([0.05, 1.25, 4.0], [0, 1.0, 0], 30) }],
			figure: { at: [0, 0, 0], turn: 0.15 },
		},
		rethink: {
			camera: pose([0.28, 1.46, 1.9], [-0.1, 1.38, 0.1], 38),
			moves: [{ at: 0, for: 4, to: pose([0.22, 1.47, 1.6], [-0.09, 1.4, 0.1], 38) }],
			figure: { at: [0, 0, 0], turn: 0.3 },
			lenses: ['thought.all', 'thought.one'],
		},
		notice: {
			camera: pose([0.6, 0.9, 4.6], [0.05, 0.92, 0], 28),
			moves: [{ at: 0, for: 3.6, to: pose([0.5, 0.95, 4.1], [0.05, 0.95, 0], 28) }],
			figure: { at: [-0.05, 0, 0], turn: 0.35 },
		},
		trace: {
			camera: pose([0.6, 1.3, 3.3], [-0.16, 0.95, 0.1], 38),
			moves: [{ at: 0.8, for: 3.6, to: pose([0.6, 1.36, 2.9], [-0.12, 0.98, 0.15], 38) }],
			figure: { at: [-0.62, 0, 0], turn: 1.05 },
		},
		places: {
			camera: pose([0, 1.3, 4.4], [0, 1.24, -0.2], 34),
			moves: [{ at: 0.5, for: 6, to: pose([0.05, 1.3, 4.2], [0, 1.24, -0.2], 34) }],
			figure: { at: [-0.26, 0, 0.2], turn: 0.7 },
		},
		request: {
			camera: pose([-0.3, 1.45, 3.1], [0.04, 1.36, -0.5], 42),
			moves: [{ at: 0, for: 7, to: pose([-0.22, 1.45, 2.9], [0.04, 1.38, -0.5], 42) }],
			figure: { at: [-0.42, 0, 0.2], turn: 1.75 },
		},
		copy: {
			camera: pose([-0.05, 1.3, 3.5], [-0.02, 1.34, -0.1], 42),
			moves: [{ at: 0.6, for: 4.5, to: pose([-0.05, 1.3, 3.1], [-0.02, 1.32, 0], 42) }],
			figure: { at: [0.14, 0, 0.1], turn: 0.05 },
		},
		flick: {
			camera: pose([0.5, 1.2, 3.9], [0, 1.24, 0], 38),
			figure: { at: [0, 0, 0.1], turn: 0.4 },
		},
		flight: {
			camera: pose([0.35, 1.05, 2.9], [0.02, 1.18, 0], 46),
			figure: { at: [-0.3, 0, -0.5], turn: 0.4 },
			sharp: ['copy'],
		},
		run: {
			camera: pose([0.75, 0.48, 1.65], [0.34, 0.82, -0.45], 38),
			moves: [{ at: 0, for: 4.8, to: pose([0.62, 0.55, 1.45], [0.34, 0.82, -0.45], 38) }],
			figure: { at: [-1.9, 0, -0.4], turn: 0.9 },
			sharp: ['browser', 'copy'],
		},
		reopen: {
			camera: pose([0.05, 1.2, 4.5], [0, 1.2, 0], 35),
			moves: [{ at: 0, for: 7, to: pose([0.05, 1.2, 4.2], [0, 1.18, 0], 35) }],
			figure: { at: [-0.34, 0, 0.1], turn: 0.55 },
		},
		clear: {
			camera: pose([0.1, 0.9, 4.8], [0, 1.02, 0], 30),
			moves: [{ at: 0, for: 6.5, to: pose([0, 1, 4.4], [0, 1.04, 0], 30) }],
			figure: { at: [0, 0, 0], turn: 0.05 },
		},
	},
};
