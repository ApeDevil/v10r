let stopCurrent: (() => void) | undefined;

/** One audio activity per page: reading aloud and voice input end each other through here. */
export function claimAudio(stop: () => void): void {
	if (stopCurrent === stop) return;
	stopCurrent?.();
	stopCurrent = stop;
}
