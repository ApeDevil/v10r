/** Uncompressed on purpose: only then does the size of an upload prove how long the recording is. */
export const RECORDING = { sampleRate: 16_000, bytesPerSample: 2, maxSeconds: 60 } as const;

export const MAX_RECORDING_SAMPLES = RECORDING.sampleRate * RECORDING.maxSeconds;
export const MAX_RECORDING_BYTES = MAX_RECORDING_SAMPLES * RECORDING.bytesPerSample;
