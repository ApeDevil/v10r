/**
 * The two ways a pose reaches the screen. Neither is the source of truth — the glyph definition
 * is — and they draw the same faces: `svg` is on screen first and always works; `webgl` is the
 * interactive view, loaded only where a probe shows it can run.
 */
export type GlyphRenderBackend = 'svg' | 'webgl';

/**
 * Whether this browser will give a hardware WebGL 2 context: asked of the browser itself, never
 * guessed from its name. A software rasteriser counts as no, so a weak device stays on SVG —
 * unless `acceptSoftware`, for a page whose point is to compare the backends anywhere.
 * The probe context is released at once; browsers allow only a handful per page.
 */
export function webglAvailable({ acceptSoftware = false } = {}): boolean {
	if (typeof document === 'undefined') return false;
	try {
		const context = document
			.createElement('canvas')
			.getContext('webgl2', { failIfMajorPerformanceCaveat: !acceptSoftware });
		context?.getExtension('WEBGL_lose_context')?.loseContext();
		return context !== null;
	} catch {
		return false;
	}
}
