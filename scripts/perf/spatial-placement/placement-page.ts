import type { Waiting } from './placements.ts';

export interface MotionReport {
	/** Milliseconds from the page's wish for a picture to that picture being handed over. */
	latencies: number[];
	/** Milliseconds between pictures handed over. */
	gaps: number[];
	/** Milliseconds between the page's animation frames. */
	frames: number[];
	pictures: number;
	/** What the worker spent on each picture, its simulated slowness included. */
	workMs: number[];
}

export interface ChangeReport {
	/** From the reader's new choice to the first picture of it. */
	answeredMs: number;
	/** Pictures of the old choice handed over after the new one was made. */
	stale: number;
}

export interface PlacementPage {
	/** Builds the drawing and shows the first picture; milliseconds until it was handed over. */
	start: () => Promise<number>;
	show: (t: number) => Promise<number>;
	/** Unfolds and collapses by the clock, `times` times: a slow drawing shows fewer pictures, it does not take longer. */
	move: (times: number) => Promise<MotionReport>;
	/** Turns round half way through an unfold. */
	turnRound: (waiting: Waiting) => Promise<ChangeReport>;
	dispose: () => void;
	graphicsBytes: () => number;
	renderer: () => string;
	/** Main-thread arithmetic, to see what a slowdown reaches: milliseconds on the page and in a worker. */
	threadSpeeds: () => Promise<{ page: number; worker: number }>;
	/** Whether the vertices of every moment are byte for byte those the page computes itself. */
	sameVertices: () => Promise<{ moments: number; differing: number }>;
	/** Sends one picture `times` times in a given form and reads what comes back. */
	pass: (form: PassForm, times: number) => Promise<void>;
	/** Bytes of one picture in each form, half way through the unfold. */
	passBytes: () => Record<PassForm, number>;
	/** What the browser says when asked to send the stage's layout itself. */
	sendLayout: () => string;
}

export const PASS_FORMS = ['moment', 'pose', 'paths', 'vertices-copied', 'vertices-transferred'] as const;
export type PassForm = (typeof PASS_FORMS)[number];

declare global {
	interface Window {
		placementPage: PlacementPage;
	}
}
