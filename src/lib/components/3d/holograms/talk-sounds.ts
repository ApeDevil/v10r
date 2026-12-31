import type { SoundName } from '#lib/holograms/hologram-talk.ts';
import type { SoundCue } from '#lib/holograms/talk-score.ts';

/** The five notes of the modules, from the heaviest to the lightest. */
const SCALE = [146.83, 220, 293.66, 369.99, 440] as const;
const HUM = [73.42, 110, 146.83] as const;
const ROOM_SECONDS = 1.7;
const ROOM_SHARE = 0.22;
const SILENT = 0.0001;

function grainOf(seed: number) {
	let state = seed;
	return () => {
		state = (state * 16807) % 2147483647;
		return (state / 2147483647) * 2 - 1;
	};
}

/** Makes every sound of a talk from oscillators and noise, so that none has to be downloaded. */
export class TalkSounds {
	readonly #context: BaseAudioContext;
	readonly #dry: GainNode;
	readonly #room: ConvolverNode;
	readonly #noise: AudioBuffer;
	#hum: { level: GainNode; sources: AudioScheduledSourceNode[] } | undefined;

	constructor(context: BaseAudioContext, out: AudioNode) {
		this.#context = context;
		this.#dry = new GainNode(context);
		this.#room = new ConvolverNode(context, { buffer: this.#echo() });
		const wet = new GainNode(context, { gain: ROOM_SHARE });
		this.#dry.connect(out);
		this.#dry.connect(this.#room).connect(wet).connect(out);
		this.#noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
		const grain = grainOf(11);
		const samples = this.#noise.getChannelData(0);
		for (let i = 0; i < samples.length; i++) samples[i] = grain();
	}

	#echo(): AudioBuffer {
		const { sampleRate } = this.#context;
		const echo = this.#context.createBuffer(2, sampleRate * ROOM_SECONDS, sampleRate);
		for (const side of [0, 1]) {
			const grain = grainOf(71 + side);
			const samples = echo.getChannelData(side);
			let soft = 0;
			for (let i = 0; i < samples.length; i++) {
				const share = i / samples.length;
				soft += (grain() - soft) * (0.75 - 0.6 * share);
				samples[i] = soft * (1 - share) ** 3.2;
			}
		}
		return echo;
	}

	#out(side: number, level: number): AudioNode {
		const pan = new StereoPannerNode(this.#context, { pan: side * 0.7 });
		pan.connect(this.#dry);
		const gain = new GainNode(this.#context, { gain: level });
		gain.connect(pan);
		return gain;
	}

	#fall(out: AudioNode, at: number, peak: number, attack: number, seconds: number): GainNode {
		const level = new GainNode(this.#context, { gain: SILENT });
		level.gain.setValueAtTime(SILENT, at);
		level.gain.exponentialRampToValueAtTime(peak, at + attack);
		level.gain.exponentialRampToValueAtTime(SILENT, at + attack + seconds);
		level.connect(out);
		return level;
	}

	#tone(
		out: AudioNode,
		at: number,
		seconds: number,
		peak: number,
		[from, to]: readonly [number, number],
		{ attack = 0.004, type = 'sine' }: { attack?: number; type?: OscillatorType } = {},
	): OscillatorNode {
		const wave = new OscillatorNode(this.#context, { type, frequency: from });
		wave.frequency.setValueAtTime(from, at);
		wave.frequency.exponentialRampToValueAtTime(to, at + attack + seconds);
		wave.connect(this.#fall(out, at, peak, attack, seconds));
		wave.start(at);
		wave.stop(at + attack + seconds + 0.05);
		return wave;
	}

	#air(
		out: AudioNode,
		at: number,
		seconds: number,
		peak: number,
		[from, to]: readonly [number, number],
		{ attack = 0.004, narrow = 1.2 }: { attack?: number; narrow?: number } = {},
	) {
		const source = new AudioBufferSourceNode(this.#context, { buffer: this.#noise, loop: true });
		const band = new BiquadFilterNode(this.#context, { type: 'bandpass', frequency: from, Q: narrow });
		band.frequency.setValueAtTime(from, at);
		band.frequency.exponentialRampToValueAtTime(to, at + attack + seconds);
		source.connect(band).connect(this.#fall(out, at, peak, attack, seconds));
		source.start(at, (at * 0.37) % 1);
		source.stop(at + attack + seconds + 0.05);
	}

	/** A struck glass bar: a tone whose overtones die away before it. */
	#bar(out: AudioNode, at: number, frequency: number, peak: number, seconds: number) {
		for (const [ratio, share, length] of [
			[1, 1, 1],
			[2.76, 0.34, 0.42],
			[5.4, 0.13, 0.2],
			[8.93, 0.05, 0.1],
		])
			this.#tone(out, at, seconds * length, peak * share, [frequency * ratio, frequency * ratio * 0.999]);
	}

	readonly #make: Record<SoundName, (out: AudioNode, at: number, seconds: number, note: number) => void> = {
		click: (out, at, _, note) => {
			this.#air(out, at, 0.022, 0.5, [3600 + note * 420, 2600 + note * 300], { attack: 0.001, narrow: 2.5 });
			this.#tone(out, at, 0.05, 0.16, [1250 + note * 170, 980 + note * 150], { attack: 0.001, type: 'triangle' });
			this.#tone(out, at + 0.012, 0.09, 0.05, [2900 + note * 260, 2880 + note * 260], { attack: 0.001 });
		},
		trace: (out, at, seconds) => {
			const [rise, fall] = [Math.min(0.12, seconds * 0.3), Math.min(0.2, seconds * 0.4)];
			const hold = new GainNode(this.#context, { gain: 0 });
			hold.gain.setValueAtTime(0, at);
			hold.gain.linearRampToValueAtTime(1, at + rise);
			hold.gain.setValueAtTime(1, at + seconds - fall);
			hold.gain.linearRampToValueAtTime(0, at + seconds);
			hold.connect(out);
			const shiver = new GainNode(this.#context, { gain: 0.034 });
			shiver.connect(hold);
			const beat = new OscillatorNode(this.#context, { frequency: 23 });
			const depth = new GainNode(this.#context, { gain: 0.014 });
			beat.connect(depth).connect(shiver.gain);
			const song = new OscillatorNode(this.#context, { type: 'triangle', frequency: SCALE[2] });
			song.frequency.setValueAtTime(SCALE[2], at);
			song.frequency.linearRampToValueAtTime(SCALE[4], at + seconds);
			song.connect(shiver);
			const scratch = new AudioBufferSourceNode(this.#context, { buffer: this.#noise, loop: true });
			const band = new BiquadFilterNode(this.#context, { type: 'bandpass', frequency: 5200, Q: 3 });
			scratch.connect(band).connect(shiver);
			for (const source of [beat, song, scratch]) {
				source.start(at);
				source.stop(at + seconds + 0.02);
			}
		},
		sweep: (out, at, seconds) => {
			this.#air(out, at, seconds * 0.8, 0.075, [700, 6400], { attack: seconds * 0.5, narrow: 1.6 });
			for (const [i, note] of [0, 2, 4].entries())
				this.#tone(out, at + i * seconds * 0.2, 1.1, 0.05, [SCALE[note], SCALE[note]], { attack: 0.18 });
		},
		tap: (out, at) => {
			this.#tone(out, at, 0.045, 0.42, [980, 520], { attack: 0.001 });
			this.#air(out, at, 0.02, 0.22, [2400, 1600], { attack: 0.001 });
			this.#bar(out, at + 0.01, SCALE[4] * 2, 0.05, 0.5);
		},
		thud: (out, at, _, note) => {
			this.#tone(out, at, 0.26, 0.62, [128, 48], { attack: 0.003 });
			this.#air(out, at, 0.09, 0.32, [420, 160], { attack: 0.002, narrow: 0.7 });
			this.#bar(out, at, SCALE[note], 0.17, 0.75);
		},
		step: (out, at, _, note) => {
			this.#tone(out, at, 0.11, 0.13, [96 + note * 10, 52], { attack: 0.003 });
			this.#air(out, at, 0.025, 0.07, [1500 + note * 200, 900], { attack: 0.001, narrow: 1.4 });
		},
		glass: (out, at, seconds, note) => this.#bar(out, at, SCALE[note] * 2, 0.15, Math.max(0.3, seconds)),
		whoosh: (out, at, seconds) => {
			this.#air(out, at, seconds * 0.55, 0.42, [420, 2300], { attack: seconds * 0.45, narrow: 0.9 });
			this.#tone(out, at, seconds * 0.5, 0.06, [180, 420], { attack: seconds * 0.4 });
		},
		dock: (out, at, _, note) => {
			this.#tone(out, at, 0.34, 0.6, [196, 73.42], { attack: 0.002 });
			this.#air(out, at, 0.03, 0.4, [2800, 1500], { attack: 0.001 });
			this.#bar(out, at + 0.015, SCALE[note], 0.24, 1.3);
			this.#bar(out, at + 0.09, SCALE[note] * 1.5, 0.1, 1.1);
		},
		swell: (out, at, seconds, note) => {
			for (const ratio of [0.5, 1, 1.5, 2])
				this.#tone(out, at, seconds * 0.75, 0.075, [SCALE[note] * ratio, SCALE[note] * ratio], {
					attack: seconds * 0.25,
				});
		},
		creak: (out, at, seconds, note) => {
			for (let i = 0; i < 5; i++)
				this.#tone(out, at + (i / 5) * seconds, 0.07, 0.05, [210 + note * 20 + i * 14, 176 + note * 20], {
					type: 'sawtooth',
					attack: 0.012,
				});
		},
		signal: (out, at, seconds) => {
			for (const [i, note] of [4, 3, 2].entries()) this.#bar(out, at + (i / 3) * seconds, SCALE[note] * 2, 0.055, 0.32);
		},
		cloth: (out, at, seconds) => this.#air(out, at, seconds, 0.09, [900, 480], { attack: 0.05, narrow: 0.6 }),
	};

	/** `when` is a time of the audio clock, `pace` the speed of playback. */
	play({ sound, for: seconds, note, level, side }: SoundCue, when: number, pace = 1) {
		this.#make[sound](this.#out(side, level), Math.max(when, this.#context.currentTime), seconds / pace, note);
	}

	/** The quiet of the room: three low tones that breathe, and a little air. */
	startHum(at: number) {
		if (this.#hum) return;
		const level = new GainNode(this.#context, { gain: 0 });
		level.gain.setValueAtTime(0, at);
		level.gain.linearRampToValueAtTime(1, at + 1.5);
		level.connect(this.#dry);
		const sources: AudioScheduledSourceNode[] = [];
		for (const [i, frequency] of HUM.entries()) {
			const breath = new OscillatorNode(this.#context, { frequency: 0.07 + i * 0.043 });
			const depth = new GainNode(this.#context, { gain: 0.006 });
			const tone = new OscillatorNode(this.#context, { type: 'triangle', frequency, detune: i * 4 - 4 });
			const own = new GainNode(this.#context, { gain: 0.018 / (1 + i * 0.6) });
			breath.connect(depth).connect(own.gain);
			tone.connect(own).connect(level);
			sources.push(breath, tone);
		}
		const air = new AudioBufferSourceNode(this.#context, { buffer: this.#noise, loop: true });
		const low = new BiquadFilterNode(this.#context, { type: 'lowpass', frequency: 260 });
		air
			.connect(low)
			.connect(new GainNode(this.#context, { gain: 0.02 }))
			.connect(level);
		sources.push(air);
		for (const source of sources) source.start(at);
		this.#hum = { level, sources };
	}

	stopHum(at: number) {
		if (!this.#hum) return;
		const { level, sources } = this.#hum;
		level.gain.cancelScheduledValues(at);
		level.gain.setTargetAtTime(0, at, 0.25);
		for (const source of sources) source.stop(at + 1.5);
		this.#hum = undefined;
	}
}
