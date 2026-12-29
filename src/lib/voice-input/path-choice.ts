import type { PathAvailability, TranscriptionPath, TranscriptionPathId } from './transcription-path.ts';

export interface PathOffer {
	path: TranscriptionPath;
	availability: PathAvailability;
}

/** The path that may start without asking, or null when the person has to choose first. */
export function pathWithoutAsking(
	offers: readonly PathOffer[],
	chosen?: TranscriptionPathId,
): TranscriptionPath | null {
	const ready = offers.filter(({ availability }) => availability === 'ready').map(({ path }) => path);
	return ready.find(({ id }) => id === chosen) ?? ready.find(({ audioLeavesDevice }) => !audioLeavesDevice) ?? null;
}
