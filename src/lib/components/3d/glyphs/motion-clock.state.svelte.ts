/**
 * The one clock a stage's ambient and functional motion runs on. It owns the only timer and the
 * only frame request, asks the schedule (`#lib/glyphs/motion-schedule.ts`) which glyphs are in
 * motion now, and publishes them as `beats`; whoever draws the stage derives its pose from them.
 *
 * It is asleep whenever nothing moves: between two beats it holds one timeout to the next beat
 * and requests no frame, and it holds nothing at all while the page is hidden, the stage is off
 * screen, or it has been told to stop. While something moves it publishes at the policy's rate
 * and no faster, so a lower rate is fewer pictures drawn, not the same pictures drawn twice.
 */
import { beatsAt, type MotionBeat, type MotionPolicy } from '#lib/glyphs/motion-schedule.ts';

/** How long a glyph takes to come to rest when something more important needs the stage. */
const SETTLE_MS = 140;
/**
 * A frame is requested this long before a picture is due: half a refresh of a 60 Hz display, so
 * the frame it gets is the refresh nearest to the moment the picture is due.
 */
const FRAME_LEAD_MS = 8;

/** What the clock has done since it was made: for the laboratory and for tests. */
export interface MotionClockCounts {
	/** Pictures published: each is one redraw of the stage. */
	pictures: number;
	/** Times it went to sleep with a timeout to the next beat, and the milliseconds it has slept. */
	sleeps: number;
	sleptMs: number;
	/** Milliseconds the last picture took from being published to being drawn. */
	lastPictureMs: number;
}

export class MotionClock {
	/** The glyphs in motion now. Empty at rest. */
	beats = $state.raw<readonly MotionBeat[]>([]);
	readonly counts: MotionClockCounts = { pictures: 0, sleeps: 0, sleptMs: 0, lastPictureMs: 0 };

	#policy: MotionPolicy | undefined;
	#keys: readonly string[] = [];
	#epoch = 0;
	#timer: ReturnType<typeof setTimeout> | undefined;
	#frame: number | undefined;
	#asleepSince: number | undefined;
	/** When the next picture is due. Counted on from picture to picture, so the rate holds on average. */
	#due = 0;
	#attended: { key: string; since: number } | undefined;
	#settling = new Map<string, { beat: MotionBeat; from: number }>();
	#settled: (() => void)[] = [];
	#hidden = false;
	#offScreen = false;

	/** Starts the stage's motion from rest, under this policy, for these glyphs. */
	run(policy: MotionPolicy, keys: readonly string[]) {
		this.#clear();
		this.#policy = policy;
		this.#keys = keys;
		this.#epoch = performance.now();
		this.#tick();
	}

	/** Stops at once, at rest. For when nothing can be seen anyway, or the stage is going away. */
	halt() {
		this.#clear();
		this.#policy = undefined;
		this.#attended = undefined;
		this.#settling.clear();
		if (this.beats.length > 0) this.beats = [];
		this.#resolve();
	}

	/** Brings every glyph in motion to rest quickly and smoothly, then stops. Resolves at rest. */
	rest(): Promise<void> {
		if (this.beats.length === 0) {
			this.halt();
			return Promise.resolve();
		}
		const now = performance.now();
		for (const beat of this.beats) if (!this.#settling.has(beat.key)) this.#settling.set(beat.key, { beat, from: now });
		this.#policy = undefined;
		this.#attended = undefined;
		const done = new Promise<void>((resolve) => this.#settled.push(resolve));
		this.#clear();
		this.#tick();
		return done;
	}

	/** The glyph that has the reader's attention, or none. */
	attend(key: string | undefined) {
		if (key === this.#attended?.key) return;
		const leaving = this.#attended && this.beats.find((beat) => beat.attended && beat.key === this.#attended?.key);
		if (leaving) this.#settling.set(leaving.key, { beat: leaving, from: performance.now() });
		this.#attended = key === undefined ? undefined : { key, since: (performance.now() - this.#epoch) / 1000 };
		if (!this.#policy) return;
		this.#clear();
		this.#tick();
	}

	/**
	 * Keeps the clock asleep while the page is hidden or `stage` is off screen, and starts it from
	 * rest when both are over. Returns what undoes it.
	 */
	watch(stage: Element): () => void {
		const visibility = () => this.#gate(document.hidden, this.#offScreen);
		const observer = new IntersectionObserver(([entry]) => this.#gate(this.#hidden, !entry.isIntersecting));
		document.addEventListener('visibilitychange', visibility);
		observer.observe(stage);
		this.#gate(document.hidden, this.#offScreen);
		return () => {
			document.removeEventListener('visibilitychange', visibility);
			observer.disconnect();
		};
	}

	#gate(hidden: boolean, offScreen: boolean) {
		const was = this.#hidden || this.#offScreen;
		this.#hidden = hidden;
		this.#offScreen = offScreen;
		const is = hidden || offScreen;
		if (is === was) return;
		this.#clear();
		if (is) {
			// Nobody is looking: no settling, no pictures.
			this.#settling.clear();
			if (this.beats.length > 0) this.beats = [];
			this.#resolve();
		} else if (this.#policy) {
			this.#epoch = performance.now();
			this.#attended = undefined;
			this.#tick();
		}
	}

	#clear() {
		if (this.#timer !== undefined) clearTimeout(this.#timer);
		if (this.#frame !== undefined) cancelAnimationFrame(this.#frame);
		this.#timer = undefined;
		this.#frame = undefined;
		if (this.#asleepSince !== undefined) this.counts.sleptMs += performance.now() - this.#asleepSince;
		this.#asleepSince = undefined;
	}

	#resolve() {
		for (const resolve of this.#settled.splice(0)) resolve();
	}

	#tick = () => {
		this.#clear();
		if (this.#hidden || this.#offScreen) return;
		const now = performance.now();
		const beats: MotionBeat[] = [];
		for (const [key, { beat, from }] of this.#settling) {
			const settling = (now - from) / SETTLE_MS;
			if (settling >= 1) this.#settling.delete(key);
			else beats.push({ ...beat, settling });
		}
		let wait = Number.POSITIVE_INFINITY;
		if (this.#policy) {
			const moment = beatsAt(this.#policy, this.#keys, (now - this.#epoch) / 1000, this.#attended);
			for (const beat of moment.beats) if (!this.#settling.has(beat.key)) beats.push(beat);
			wait = moment.wait;
		}
		if (beats.length === 0) {
			// At rest: one last picture if something was moving, then sleep until the next beat, if any.
			if (this.beats.length > 0) this.#publish([]);
			this.#resolve();
			if (Number.isFinite(wait)) {
				this.counts.sleeps++;
				this.#asleepSince = now;
				this.#timer = setTimeout(this.#tick, wait * 1000 + 1);
			}
			return;
		}
		const fromRest = this.beats.length === 0;
		this.#publish(beats);
		// Settling is short and runs at the display's rate; everything else at the policy's.
		const interval = this.#settling.size > 0 || !this.#policy ? 0 : 1000 / this.#policy.rate;
		// A display shows pictures only on its refreshes, so one picture may be late; the next is
		// due on from when this one was, not from when it came, and the rate is the policy's.
		this.#due = fromRest ? now + interval : Math.max(this.#due + interval, now + interval / 2);
		const ahead = this.#due - performance.now() - FRAME_LEAD_MS;
		const request = () => {
			this.#timer = undefined;
			this.#frame = requestAnimationFrame(this.#tick);
		};
		if (interval === 0 || ahead <= 0) request();
		else this.#timer = setTimeout(request, ahead);
	};

	#publish(beats: readonly MotionBeat[]) {
		const started = performance.now();
		this.beats = beats;
		this.counts.pictures++;
		// After the effects this assignment schedules have drawn the stage.
		queueMicrotask(() => queueMicrotask(() => (this.counts.lastPictureMs = performance.now() - started)));
	}
}
