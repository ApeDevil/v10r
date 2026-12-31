import type { SoundCue } from '#lib/holograms/talk-score.ts';
import { TalkSounds } from './talk-sounds.ts';

const FURTHEST_APART = 0.12;
const LONGEST_STEP = 0.4;
const HUSH_AFTER_MS = 400;
const HUSH_SECONDS = 0.08;
const REST_AFTER_MS = 600;
const LOUDNESS = 0.8;

export interface Hearing {
	voice: boolean;
	effects: boolean;
}

/** What is heard while a talk plays: his voice from a file, everything else made as it happens. */
export class TalkAudio {
	readonly #context = new AudioContext();
	readonly #out: GainNode;
	readonly #sounds: TalkSounds;
	readonly #voice: HTMLAudioElement | undefined;
	#score: readonly SoundCue[] = [];
	#hearing: Hearing = { voice: true, effects: true };
	#heard = 0;
	#sounding = false;
	#hush: ReturnType<typeof setTimeout> | undefined;
	#rest: ReturnType<typeof setTimeout> | undefined;

	constructor(voice: string | undefined) {
		const limit = new DynamicsCompressorNode(this.#context, { threshold: -10, ratio: 5, attack: 0.004, release: 0.18 });
		limit.connect(this.#context.destination);
		this.#out = new GainNode(this.#context, { gain: 0 });
		this.#out.connect(limit);
		this.#sounds = new TalkSounds(this.#context, this.#out);
		if (voice) {
			this.#voice = new Audio(voice);
			this.#voice.preload = 'auto';
		}
	}

	set score(score: readonly SoundCue[]) {
		this.#score = score;
	}

	set hearing(hearing: Hearing) {
		this.#hearing = hearing;
	}

	/** Called for every picture; when the pictures stop, so does the sound. */
	follow(seconds: number, playing: boolean, pace: number) {
		clearTimeout(this.#hush);
		if (!playing) {
			this.#quiet();
			this.#heard = seconds;
			return;
		}
		this.#hush = setTimeout(() => this.#quiet(), HUSH_AFTER_MS);
		this.#sound(seconds, pace);
		this.#speak(seconds, pace);
		this.#heard = seconds;
	}

	#sound(seconds: number, pace: number) {
		if (!this.#hearing.effects) {
			this.#silence();
			return;
		}
		const now = this.#context.currentTime;
		if (!this.#sounding) {
			this.#sounding = true;
			clearTimeout(this.#rest);
			void this.#context.resume();
			this.#sounds.startHum(now);
			this.#out.gain.cancelScheduledValues(now);
			this.#out.gain.setTargetAtTime(LOUDNESS, now, 0.04);
		}
		const step = seconds - this.#heard;
		if (step < 0 || step > LONGEST_STEP) return;
		for (const cue of this.#score) if (cue.at >= this.#heard && cue.at < seconds) this.#sounds.play(cue, now, pace);
	}

	#speak(seconds: number, pace: number) {
		const voice = this.#voice;
		if (!voice) return;
		if (!this.#hearing.voice || seconds >= voice.duration) {
			voice.pause();
			return;
		}
		voice.playbackRate = pace;
		if (Math.abs(voice.currentTime - seconds) > FURTHEST_APART * Math.max(1, pace)) voice.currentTime = seconds;
		if (voice.paused) void voice.play().catch(() => {});
	}

	#silence() {
		if (!this.#sounding) return;
		this.#sounding = false;
		const now = this.#context.currentTime;
		this.#sounds.stopHum(now);
		this.#out.gain.cancelScheduledValues(now);
		this.#out.gain.setTargetAtTime(0, now, HUSH_SECONDS);
		this.#rest = setTimeout(() => void this.#context.suspend(), REST_AFTER_MS);
	}

	#quiet() {
		this.#silence();
		this.#voice?.pause();
	}

	dispose() {
		clearTimeout(this.#hush);
		clearTimeout(this.#rest);
		this.#voice?.pause();
		void this.#context.close();
	}
}
