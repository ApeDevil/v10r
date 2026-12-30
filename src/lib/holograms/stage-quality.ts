export type StageQuality = 'full' | 'light';

const WATCHED_PICTURES = 24;
const PATIENCE = 1.45;

export class PictureWatch {
	#last: number | undefined;
	#gaps: number[] = [];

	pause() {
		this.#last = undefined;
	}

	late(now: number, planned: number): boolean {
		if (this.#last !== undefined) this.#gaps.push(now - this.#last);
		this.#last = now;
		if (this.#gaps.length < WATCHED_PICTURES) return false;
		const middle = this.#gaps.toSorted((a, b) => a - b)[WATCHED_PICTURES >> 1];
		this.#gaps = [];
		return middle > planned * PATIENCE;
	}
}
