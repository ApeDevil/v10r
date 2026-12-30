import { readFileSync, writeFileSync } from 'node:fs';
import { RECORDING_RATE } from './sound-room.ts';

const HEADER_BYTES = 44;
const FULL_SCALE = 32_768;
const FRAME_MS = 20;
const AUDIBLE_DB = -50;
const CLIPPED_RUN = 3;

export interface SoundMeasures {
	seconds: number;
	/** Mean loudness of the audible parts, in decibels below full scale. */
	loudnessDb: number;
	/** Share of samples in runs that sit at full scale. */
	clipped: number;
	/** The longest quiet stretch between two audible parts. */
	longestGapSeconds: number;
}

const decibels = (level: number) => 20 * Math.log10(Math.max(level, 1 / FULL_SCALE));

export function readRecording(path: string): Int16Array {
	const file = readFileSync(path);
	const samples = new Int16Array(Math.floor((file.length - HEADER_BYTES) / 2));
	for (const index of samples.keys()) samples[index] = file.readInt16LE(HEADER_BYTES + index * 2);
	return samples;
}

export function passage(samples: Int16Array, fromMs: number, toMs: number): Int16Array {
	const at = (ms: number) => Math.max(0, Math.round((ms * RECORDING_RATE) / 1000));
	return samples.subarray(at(fromMs), at(toMs));
}

export function writeClip(path: string, samples: Int16Array): void {
	const clip = Buffer.alloc(HEADER_BYTES + samples.length * 2);
	clip.write('RIFF', 0);
	clip.writeUInt32LE(clip.length - 8, 4);
	clip.write('WAVEfmt ', 8);
	clip.writeUInt32LE(16, 16);
	clip.writeUInt16LE(1, 20);
	clip.writeUInt16LE(1, 22);
	clip.writeUInt32LE(RECORDING_RATE, 24);
	clip.writeUInt32LE(RECORDING_RATE * 2, 28);
	clip.writeUInt16LE(2, 32);
	clip.writeUInt16LE(16, 34);
	clip.write('data', 36);
	clip.writeUInt32LE(samples.length * 2, 40);
	for (const [index, sample] of samples.entries()) clip.writeInt16LE(sample, HEADER_BYTES + index * 2);
	writeFileSync(path, clip);
}

const FRAME = (RECORDING_RATE * FRAME_MS) / 1000;

function audibleFrames(samples: Int16Array): { start: number; length: number; energy: number }[] {
	const audible = [];
	for (let start = 0; start < samples.length; start += FRAME) {
		const frame = samples.subarray(start, start + FRAME);
		const energy = frame.reduce((sum, sample) => sum + (sample / FULL_SCALE) ** 2, 0);
		if (decibels(Math.sqrt(energy / frame.length)) >= AUDIBLE_DB) audible.push({ start, length: frame.length, energy });
	}
	return audible;
}

/** Without the silence before and after, in which Whisper invents words such as subtitle credits. */
export function withoutQuietEnds(samples: Int16Array): Int16Array {
	const audible = audibleFrames(samples);
	const [first] = audible;
	const last = audible.at(-1);
	if (!first || !last) return samples;
	return samples.subarray(Math.max(0, first.start - 10 * FRAME), last.start + 11 * FRAME);
}

export function measureSound(samples: Int16Array): SoundMeasures {
	const audible = audibleFrames(samples);
	const energy = audible.reduce((sum, frame) => sum + frame.energy, 0);
	const length = audible.reduce((sum, frame) => sum + frame.length, 0);
	const gaps = audible.slice(1).map(({ start }, index) => start - (audible[index]?.start ?? 0) - FRAME);
	let clipped = 0;
	let run = 0;
	for (const sample of samples) {
		run = Math.abs(sample) >= FULL_SCALE - 1 ? run + 1 : 0;
		if (run === CLIPPED_RUN) clipped += CLIPPED_RUN;
		else if (run > CLIPPED_RUN) clipped += 1;
	}
	return {
		seconds: samples.length / RECORDING_RATE,
		loudnessDb: length === 0 ? Number.NEGATIVE_INFINITY : decibels(Math.sqrt(energy / length)),
		clipped: samples.length === 0 ? 0 : clipped / samples.length,
		longestGapSeconds: gaps.reduce((longest, gap) => Math.max(longest, gap), 0) / RECORDING_RATE,
	};
}

export const isQuiet = (samples: Int16Array) => audibleFrames(samples).length === 0;
