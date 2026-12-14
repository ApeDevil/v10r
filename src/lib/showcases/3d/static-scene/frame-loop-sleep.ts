/**
 * A Threlte canvas renders on demand but keeps its frame loop running at the display's rate.
 * This lets the loop sleep once frames stop drawing and wakes it when something may draw again.
 * Invalidations stay pending while it sleeps, so a wake draws whatever was asked for meanwhile.
 * A disposed renderer keeps no loop, so no later wake restarts it.
 * three requests the next frame after a frame's callback returns, so the stop waits for that.
 */
type FrameCallback = ((time: number, frame?: XRFrame) => void) | null;

export interface LoopedRenderer {
	setAnimationLoop(callback: FrameCallback): void;
	info: { render: { frame: number } };
	dispose?(): void;
}

export interface FrameLoopSleep {
	wake(): void;
	/** Holds the loop asleep while the canvas cannot be seen, whatever it would draw. */
	hold(held: boolean): void;
	readonly asleep: boolean;
}

/** Frames in a row that draw nothing before the loop sleeps: half a second at 60 Hz. */
export const STILL_FRAMES = 30;

export function sleepWhenStill(renderer: LoopedRenderer, stillFrames = STILL_FRAMES): FrameLoopSleep {
	const setLoop = renderer.setAnimationLoop.bind(renderer);
	let loop: FrameCallback = null;
	let still = 0;
	let running = false;
	let held = false;

	const sleep = () => {
		running = false;
		setLoop(null);
	};
	const tick = (time: number, frame?: XRFrame) => {
		const drawn = renderer.info.render.frame;
		loop?.(time, frame);
		still = renderer.info.render.frame === drawn ? still + 1 : 0;
		if (still < stillFrames) return;
		running = false;
		queueMicrotask(() => {
			if (!running) setLoop(null);
		});
	};
	const wake = () => {
		still = 0;
		if (running || held || !loop) return;
		running = true;
		setLoop(tick);
	};

	renderer.setAnimationLoop = (callback) => {
		loop = callback;
		if (callback) wake();
		else sleep();
	};

	const dispose = renderer.dispose;
	if (dispose)
		renderer.dispose = () => {
			renderer.setAnimationLoop(null);
			dispose.call(renderer);
		};

	return {
		wake,
		hold(next) {
			held = next;
			if (held) sleep();
			else wake();
		},
		get asleep() {
			return !running;
		},
	};
}
