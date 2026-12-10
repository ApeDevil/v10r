/**
 * The reading speeds a reader steps through with the speed control, normal first: a small range most
 * on-device voices keep intelligible. The control shows each one (`ReadAloudPlayer.svelte`, formatted
 * where the page is written) and the narration speaks at it (`narration.ts`). Kept for the page's
 * life, never stored.
 */
export const READING_RATES = [1, 1.25, 1.5, 0.75] as const;
