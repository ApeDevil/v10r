/**
 * The clock an explainer's operating sequence plays on. It owns the only frame request the
 * explainer makes and holds none while the sequence is paused, the page is hidden or the picture
 * is off screen: a paused explainer draws nothing.
 *
 * It publishes at most `PICTURES_PER_SECOND` pictures, like the stage's motion clock, so a lower
 * rate is fewer pictures drawn. What a second of playback does is `explainer-playback.ts`.
 */
import { advanced, type Playback, playbackAtRest } from '#lib/explainers/explainer-playback.ts';

const PICTURES_PER_SECOND = 30;
/** A frame is taken this long before a picture is due, so the nearest refresh draws it. */
const FRAME_LEAD_MS = 8;
/** A gap longer than this is a suspended tab or a debugger, not time the reader watched. */
const LONGEST_STEP_MS = 250;

export class PlaybackClock {
	playback = $state.raw<Playback>(playbackAtRest(false));
	/** Pictures published since it was made: for the laboratory and for tests. */
	pictures = 0;

	#steps: number;
	#rate: number;
	#frame: number | undefined;
	#last = 0;
	#due = 0;
	#hidden = false;
	#offScreen = false;

	constructor(steps: number, step?: number, rate = PICTURES_PER_SECOND) {
		this.#steps = steps;
		this.#rate = rate;
		this.playback = playbackAtRest(false, step);
	}

	/** Replaces the playback with what a pure step made of it, and wakes or stops accordingly. */
	set(next: Playback) {
		this.playback = next;
		this.#wake();
	}

	/** Keeps the clock asleep while the page is hidden or `picture` is off screen. */
	watch(picture: Element): () => void {
		const visibility = () => this.#gate(document.hidden, this.#offScreen);
		const observer = new IntersectionObserver(([entry]) => this.#gate(this.#hidden, !entry.isIntersecting));
		document.addEventListener('visibilitychange', visibility);
		observer.observe(picture);
		this.#gate(document.hidden, this.#offScreen);
		return () => {
			document.removeEventListener('visibilitychange', visibility);
			observer.disconnect();
			this.halt();
		};
	}

	/** Stops asking for frames. The playback keeps its place. */
	halt() {
		if (this.#frame !== undefined) cancelAnimationFrame(this.#frame);
		this.#frame = undefined;
	}

	#gate(hidden: boolean, offScreen: boolean) {
		this.#hidden = hidden;
		this.#offScreen = offScreen;
		if (hidden || offScreen) this.halt();
		else this.#wake();
	}

	#wake() {
		if (!this.playback.playing || this.#hidden || this.#offScreen) {
			this.halt();
			return;
		}
		if (this.#frame !== undefined) return;
		this.#last = performance.now();
		this.#due = this.#last;
		this.#frame = requestAnimationFrame(this.#tick);
	}

	#tick = (now: number) => {
		this.#frame = undefined;
		if (now >= this.#due - FRAME_LEAD_MS) {
			const passed = Math.min(now - this.#last, LONGEST_STEP_MS);
			this.#last = now;
			this.#due = Math.max(this.#due + 1000 / this.#rate, now);
			this.playback = advanced(this.playback, passed / 1000, this.#steps);
			this.pictures++;
		}
		if (this.playback.playing && !this.#hidden && !this.#offScreen) this.#frame = requestAnimationFrame(this.#tick);
	};
}
