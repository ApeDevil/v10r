/**
 * Which parts of a vertex array a GPU buffer still lacks. A render backend keeps a mirror of what
 * it last uploaded (the buffer attribute's own array); each frame the newly written array is
 * compared with it over the range the frame draws, the changed values are copied into the mirror,
 * and only the ranges that changed are marked for upload. A frame that changes nothing (a turn of
 * the view, a resize, a redraw for the theme) uploads nothing, and one glyph in motion uploads
 * about its own share of the stage.
 *
 * Changes fewer than `gap` values apart share one range: every upload call has a fixed cost, so a
 * few hundred unchanged values are cheaper sent than skipped, and a stage in motion stays at a
 * handful of calls per frame instead of one per moving face.
 */

/** What three's `BufferAttribute` offers for a partial upload. */
export interface UploadTarget {
	array: Float32Array;
	addUpdateRange(start: number, count: number): void;
	needsUpdate: boolean;
}

export const UPLOAD_RANGE_GAP = 1024;

/**
 * Copies `next[0, length)` into `target.array` and marks the ranges where the two differed, in
 * ascending order. Afterwards the array equals `next` in value over that range, so the upload
 * leaves the GPU buffer equal to it too. Marks nothing, and requests no upload, when nothing differed.
 */
export function addUploadRanges(target: UploadTarget, next: Float32Array, length: number, gap = UPLOAD_RANGE_GAP) {
	const mirror = target.array;
	let start = -1;
	let end = -gap;
	for (let at = 0; at < length; at++) {
		if (mirror[at] === next[at]) continue;
		mirror[at] = next[at];
		if (at - end >= gap) {
			if (start >= 0) target.addUpdateRange(start, end - start);
			start = at;
		}
		end = at + 1;
	}
	if (start < 0) return;
	target.addUpdateRange(start, end - start);
	target.needsUpdate = true;
}
