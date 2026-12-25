export interface PictureDifference {
	pixels: number;
	drawn: number;
	/** Pixels that differ at all. */
	changed: number;
	/** Pixels that differ by more than 32 of 255. */
	over32: number;
	/** Those of them that no smoothing of a nearby edge explains: a shape moved or changed colour. */
	offEdge: number;
	largest: number;
}

/** Runs inside a page: two PNG screenshots, as base64, pixel by pixel. */
export async function comparePictures(shots: [string, string]): Promise<PictureDifference> {
	const [a, b] = await Promise.all(
		shots.map(async (shot) => {
			const image = new Image();
			image.src = `data:image/png;base64,${shot}`;
			await image.decode();
			const context = new OffscreenCanvas(image.width, image.height).getContext(
				'2d',
			) as OffscreenCanvasRenderingContext2D;
			context.drawImage(image, 0, 0);
			return context.getImageData(0, 0, image.width, image.height);
		}),
	);
	if (a.width !== b.width || a.height !== b.height) throw new Error('the pictures differ in size');
	const outsideNeighbours = (one: ImageData, other: ImageData, at: number) => {
		const x = (at / 4) % one.width;
		const y = Math.floor(at / 4 / one.width);
		return [0, 1, 2].some((channel) => {
			let [low, high] = [255, 0];
			for (let dy = -1; dy <= 1; dy++)
				for (let dx = -1; dx <= 1; dx++) {
					const column = Math.min(one.width - 1, Math.max(0, x + dx));
					const row = Math.min(one.height - 1, Math.max(0, y + dy));
					const value = other.data[(row * one.width + column) * 4 + channel];
					low = Math.min(low, value);
					high = Math.max(high, value);
				}
			return one.data[at + channel] < low - 32 || one.data[at + channel] > high + 32;
		});
	};
	const found = { pixels: a.width * a.height, drawn: 0, changed: 0, over32: 0, offEdge: 0, largest: 0 };
	for (let at = 0; at < a.data.length; at += 4) {
		const apart = Math.max(...[0, 1, 2].map((channel) => Math.abs(a.data[at + channel] - b.data[at + channel])));
		if ([0, 1, 2].some((channel) => a.data[at + channel] !== a.data[channel])) found.drawn++;
		if (apart > 0) found.changed++;
		if (apart > 32) {
			found.over32++;
			if (outsideNeighbours(a, b, at)) found.offEdge++;
		}
		found.largest = Math.max(found.largest, apart);
	}
	return found;
}
