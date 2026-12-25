import type { GlyphVertices } from '#lib/glyphs/glyph-vertices.ts';

/** Sends back what it was sent, in the same way. */
self.onmessage = ({ data }: MessageEvent<{ value: unknown; give: boolean } | { spin: number }>) => {
	if ('spin' in data) {
		const started = performance.now();
		let sum = 0;
		for (let index = 0; index < data.spin; index++) sum += Math.sqrt(index);
		self.postMessage({ ms: performance.now() - started, sum });
		return;
	}
	const vertices = data.value as GlyphVertices;
	self.postMessage(data, { transfer: data.give ? [vertices.positions.buffer, vertices.colors.buffer] : [] });
};
