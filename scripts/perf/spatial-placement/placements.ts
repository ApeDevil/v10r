/**
 * Who does what for one picture of the unfold. `place` says where the pose becomes something to draw, `draws` who turns
 * that into commands. Every row draws the same moments; `svg` and `webgl` are what the product
 * browser ships, `svg-one-pose` hands the same component the stage as one pose, as every other row gets it.
 */
export const PLACEMENTS = {
	nothing: { place: 'page', draws: 'nobody' },
	svg: { place: 'page', draws: 'elements' },
	'svg-one-pose': { place: 'page', draws: 'elements' },
	'svg-worker-paths': { place: 'worker', draws: 'elements' },
	webgl: { place: 'page', draws: 'three' },
	'gl-page': { place: 'page', draws: 'gl' },
	'gl-gpu-faces': { place: 'gpu', draws: 'gl' },
	'gl-worker-vertices': { place: 'worker', draws: 'gl' },
	'gl-worker': { place: 'worker', draws: 'gl-in-worker' },
	'canvas-page': { place: 'page', draws: '2d' },
	'canvas-worker': { place: 'worker', draws: '2d-in-worker' },
} as const;
export type WorkPlacement = keyof typeof PLACEMENTS;
export const PLACEMENT_NAMES = Object.keys(PLACEMENTS) as WorkPlacement[];

export const usesWorker = (placement: WorkPlacement): boolean => PLACEMENTS[placement].place === 'worker';
export const usesCanvas = (placement: WorkPlacement): boolean => /gl|2d/.test(PLACEMENTS[placement].draws);

/** What happens to asks a worker has not answered when a newer one arrives. */
export type Waiting = 'newest-wins' | 'every-ask' | 'restart';

/** An unfold lasts 560 ms: these are the pictures a 60 Hz display would show of it. */
export const MOTION_MS = 560;
export const PICTURES = 34;
