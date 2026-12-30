import type { PathAvailability, TranscriptionPath, TranscriptionPathId } from './transcription-path.ts';

export const AVAILABILITY_WAIT_MS = 4000;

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

export function pathOffers(paths: readonly TranscriptionPath[], language: string): Promise<PathOffer[]> {
	return Promise.all(paths.map(async (path) => ({ path, availability: await availabilityInTime(path, language) })));
}

function availabilityInTime(path: TranscriptionPath, language: string): Promise<PathAvailability> {
	return new Promise((resolve) => {
		const timer = setTimeout(() => resolve('unavailable'), AVAILABILITY_WAIT_MS);
		path
			.availability(language)
			.catch((): PathAvailability => 'unavailable')
			.then((availability) => {
				clearTimeout(timer);
				resolve(availability);
			});
	});
}
